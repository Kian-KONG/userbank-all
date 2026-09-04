from pathlib import Path

import pytest

from src.core.config import Settings
from src.core.exceptions import BadRequestError
from src.services.tables import (
    execute_sql,
    extract_sql,
    ingest_table,
    validate_sql,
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
    from src.services.tables import delete_table, parquet_path

    assert parquet_path(settings, "local-dev-eb", "crosstab-1").is_file()
    assert delete_table(settings, "local-dev-eb", "crosstab-1") == 1
    assert not parquet_path(settings, "local-dev-eb", "crosstab-1").exists()
    assert delete_table(settings, "local-dev-eb", "crosstab-1") == 0
