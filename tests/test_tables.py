from pathlib import Path
import json

from unittest.mock import AsyncMock, patch

import pytest

from src.core.config import Settings
from src.core.exceptions import BadRequestError
from src.services.tables import (
    delete_table,
    execute_sql,
    extract_sql,
    ingest_table,
    list_table_documents,
    parquet_path,
    query_table,
    validate_sql,
    GENERIC_PARQUET,
    LEGACY_PARQUET,
    TABLE_PARQUET,
)


def test_extract_and_validate_sql_wraps_limit() -> None:
    sql = extract_sql("```sql\nSELECT option, value FROM survey WHERE country = 'Japan'\n```")
    wrapped = validate_sql(sql, 50)
    assert wrapped.lower().startswith("select")
    assert "limit 50" in wrapped.lower()


def test_validate_sql_allows_replace_function_and_rejects_write() -> None:
    wrapped = validate_sql(
        "SELECT replace(country, 'HongKong', 'Hong Kong') AS country FROM survey",
        50,
    )
    assert "replace(" in wrapped.lower()
    with pytest.raises(BadRequestError):
        validate_sql("DROP TABLE survey", 50)
    with pytest.raises(BadRequestError):
        validate_sql("SELECT 1; SELECT 2", 50)
    with pytest.raises(BadRequestError):
        validate_sql("SELECT * FROM read_csv_auto('secret.csv')", 50)


def test_ingest_and_sql_query(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path))
    rows = [
        {
            "source_file": "crosstab.xlsx",
            "sheet": "Counts",
            "question": "What age group do you fall under?",
            "option": "25-34",
            "country": "Japan",
            "cluster": 2,
            "metric": "pct",
            "value": 0.079,
        },
        {
            "source_file": "crosstab.xlsx",
            "sheet": "Counts",
            "question": "Warranty Period",
            "option": "Must Have",
            "country": "Japan",
            "cluster": 2,
            "metric": "pct",
            "value": 0.42,
        },
        {
            "source_file": "crosstab.xlsx",
            "sheet": "Counts",
            "question": "Programmable thermostat",
            "option": "Must Have",
            "country": "Japan",
            "cluster": 2,
            "metric": "pct",
            "value": 0.31,
        },
        {
            "source_file": "crosstab.xlsx",
            "sheet": "Counts",
            "question": "Design",
            "option": "Must Have",
            "country": "Japan",
            "cluster": 2,
            "metric": "pct",
            "value": 0.11,
        },
    ]
    result = ingest_table(
        settings,
        group_id="local-dev-eb",
        document_id="crosstab-1",
        rows=rows,
        catalog=[
            {
                "sheet": "Counts",
                "question": "What age group do you fall under?",
                "options": ["25-34"],
                "countries": ["Japan"],
                "clusters": [2],
            }
        ],
        filename="crosstab.xlsx",
    )
    assert result["row_count"] == 4

    columns, fetched = execute_sql(
        settings,
        group_id="local-dev-eb",
        document_ids=["crosstab-1"],
        sql=(
            "SELECT option, value FROM survey "
            "WHERE country = 'Japan' AND cluster = 2 AND metric = 'pct' "
            "AND question = 'What age group do you fall under?'"
        ),
        limit=50,
    )
    assert "option" in columns
    assert fetched == [["25-34", 0.079]]

    _columns, ranked = execute_sql(
        settings,
        group_id="local-dev-eb",
        document_ids=["crosstab-1"],
        sql=(
            "SELECT question, value FROM survey "
            "WHERE country = 'Japan' AND cluster = 2 AND metric = 'pct' "
            "AND option = 'Must Have' "
            "ORDER BY value DESC LIMIT 3"
        ),
        limit=50,
    )
    assert [row[0] for row in ranked] == ["Warranty Period", "Programmable thermostat", "Design"]


def test_delete_table_removes_parquet(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path))
    ingest_table(
        settings,
        group_id="local-dev-eb",
        document_id="crosstab-1",
        rows=[
            {
                "question": "Age",
                "option": "21-34",
                "country": "Japan",
                "cluster": 2,
                "metric": "pct",
                "value": 0.2,
            }
        ],
        catalog=[],
        filename="crosstab.xlsx",
    )
    path = parquet_path(settings, "local-dev-eb", "crosstab-1")
    assert path.name == TABLE_PARQUET
    assert path.is_file()
    assert not (path.parent / LEGACY_PARQUET).exists()
    assert delete_table(settings, "local-dev-eb", "crosstab-1") == 1
    assert not parquet_path(settings, "local-dev-eb", "crosstab-1").exists()
    assert delete_table(settings, "local-dev-eb", "crosstab-1") == 0


def test_ingest_generic_table_keeps_inferred_columns(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path))
    result = ingest_table(
        settings,
        group_id="local-dev-eb",
        document_id="sales-1",
        rows=[
            {
                "source_file": "sales.xlsx",
                "sheet": "Sales",
                "excel_row": 2,
                "Region": "EU",
                "Units": 10,
            }
        ],
        catalog=[{"sheet": "Sales", "columns": ["Region", "Units"], "sql_columns": ["Region", "Units"]}],
        filename="sales.xlsx",
        table_kind="generic",
        schema_text="Table data (\n  Region VARCHAR,\n  Units DOUBLE\n)\n",
    )
    assert result["row_count"] == 1
    meta = json.loads(
        (tmp_path / "local-dev-eb" / "sales-1" / "meta.json").read_text(encoding="utf-8")
    )
    assert meta["table_kind"] == "generic"
    columns, fetched = execute_sql(
        settings,
        group_id="local-dev-eb",
        document_ids=["sales-1"],
        sql="SELECT Region, Units FROM data WHERE Region = 'EU'",
        limit=50,
        table_kind="generic",
    )
    assert "Region" in columns
    assert fetched == [["EU", 10.0]] or fetched == [["EU", 10]]


def test_unknown_table_kind_does_not_become_survey(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path))
    ingest_table(
        settings,
        group_id="local-dev-eb",
        document_id="other-1",
        rows=[{"sheet": "A", "excel_row": 1, "Region": "EU"}],
        filename="other.xlsx",
        table_kind="finance",
    )
    meta = json.loads(
        (tmp_path / "local-dev-eb" / "other-1" / "meta.json").read_text(encoding="utf-8")
    )
    assert meta["table_kind"] == "generic"
    assert "country" not in meta["schema_text"]
    columns, fetched = execute_sql(
        settings,
        group_id="local-dev-eb",
        document_ids=["other-1"],
        sql="SELECT Region FROM data WHERE Region = 'EU'",
        limit=50,
        table_kind="generic",
    )
    assert fetched[0][0] == "EU"


def test_query_reads_legacy_crosstab_parquet(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path))
    ingest_table(
        settings,
        group_id="local-dev-eb",
        document_id="legacy-1",
        rows=[
            {
                "question": "Age",
                "option": "25-34",
                "country": "Japan",
                "cluster": 2,
                "metric": "pct",
                "value": 0.079,
            }
        ],
        catalog=[],
        filename="crosstab.xlsx",
    )
    dest = tmp_path / "local-dev-eb" / "legacy-1"
    modern = dest / TABLE_PARQUET
    legacy = dest / LEGACY_PARQUET
    modern.rename(legacy)
    assert parquet_path(settings, "local-dev-eb", "legacy-1") == legacy
    assert list_table_documents(settings, "local-dev-eb") == ["legacy-1"]
    _columns, fetched = execute_sql(
        settings,
        group_id="local-dev-eb",
        document_ids=["legacy-1"],
        sql="SELECT option, value FROM survey WHERE country = 'Japan'",
        limit=50,
    )
    assert fetched == [["25-34", 0.079]]


def test_ingest_keeps_generic_extra_table(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path))
    result = ingest_table(
        settings,
        group_id="local-dev-eb",
        document_id="mixed-1",
        rows=[
            {
                "question": "Age",
                "option": "25-34",
                "country": "Japan",
                "cluster": 2,
                "metric": "pct",
                "value": 0.079,
            }
        ],
        catalog=[{"question": "Age", "options": ["25-34"], "countries": ["Japan"]}],
        filename="mixed.xlsx",
        table_kind="survey",
        extra_tables=[
            {
                "table_kind": "generic",
                "rows": [
                    {
                        "sheet": "Sales",
                        "excel_row": 2,
                        "Region": "EU",
                        "Units": 10,
                    }
                ],
                "catalog": [{"sheet": "Sales", "sql_columns": ["Region", "Units"]}],
                "schema_text": "Table data (\n  Region VARCHAR,\n  Units DOUBLE\n)\n",
            }
        ],
    )
    assert result["row_count"] == 1
    assert result["extra_row_count"] == 1
    dest = tmp_path / "local-dev-eb" / "mixed-1"
    assert (dest / TABLE_PARQUET).is_file()
    assert (dest / GENERIC_PARQUET).is_file()
    _columns, survey_rows = execute_sql(
        settings,
        group_id="local-dev-eb",
        document_ids=["mixed-1"],
        sql="SELECT option FROM survey WHERE country = 'Japan'",
        limit=50,
        table_kind="survey",
    )
    assert survey_rows == [["25-34"]]
    _columns, generic_rows = execute_sql(
        settings,
        group_id="local-dev-eb",
        document_ids=["mixed-1"],
        sql="SELECT Region FROM data WHERE Region = 'EU'",
        limit=50,
        table_kind="generic",
    )
    assert generic_rows[0][0] == "EU"
    assert parquet_path(settings, "local-dev-eb", "mixed-1", "generic").name == GENERIC_PARQUET


@pytest.mark.asyncio
async def test_query_table_generates_and_repairs_sql(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path), llm_api_key="test-key")
    ingest_table(
        settings,
        group_id="local-dev-eb",
        document_id="crosstab-1",
        rows=[
            {
                "question": "Age",
                "option": "25-34",
                "country": "Japan",
                "cluster": 2,
                "metric": "pct",
                "value": 0.079,
            }
        ],
        catalog=[{"question": "Age", "countries": ["Japan"]}],
        filename="crosstab.xlsx",
    )
    with patch(
        "src.services.tables.generate_sql",
        new_callable=AsyncMock,
        return_value="SELECT option, value FROM survey WHERE country = 'Japan'",
    ) as gen:
        result = await query_table(
            settings,
            group_id="local-dev-eb",
            question="Japan age share",
            document_id="crosstab-1",
        )
    assert result["repaired"] is False
    assert result["rows"] == [["25-34", 0.079]]
    gen.assert_awaited_once()

    with patch(
        "src.services.tables.generate_sql",
        new_callable=AsyncMock,
        side_effect=[
            "SELECT missing FROM survey",
            "SELECT option FROM survey WHERE country = 'Japan'",
        ],
    ) as gen:
        repaired = await query_table(
            settings,
            group_id="local-dev-eb",
            question="Japan age share",
            document_id="crosstab-1",
        )
    assert repaired["repaired"] is True
    assert repaired["rows"] == [["25-34"]]
    assert gen.await_count == 2


@pytest.mark.asyncio
async def test_query_table_uses_generic_extra_kind(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path), llm_api_key="test-key")
    ingest_table(
        settings,
        group_id="local-dev-eb",
        document_id="mixed-1",
        rows=[
            {
                "question": "Age",
                "option": "25-34",
                "country": "Japan",
                "metric": "pct",
                "value": 0.079,
            }
        ],
        filename="mixed.xlsx",
        table_kind="survey",
        extra_tables=[
            {
                "table_kind": "generic",
                "rows": [{"sheet": "Sales", "Region": "EU", "Units": 10}],
            }
        ],
    )
    with patch(
        "src.services.tables.generate_sql",
        new_callable=AsyncMock,
        return_value="SELECT Region, Units FROM data WHERE Region = 'EU'",
    ):
        result = await query_table(
            settings,
            group_id="local-dev-eb",
            question="EU units",
            document_id="mixed-1",
            table_kind="generic",
        )
    assert result["rows"][0][0] == "EU"

