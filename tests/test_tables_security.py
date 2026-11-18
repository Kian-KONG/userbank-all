"""Regression tests for the tables security hardening.

Covers: SQL validation (replacement scans / scan functions), path traversal
guards (_safe_id / document_dir / delete_table), the execute_sql end-to-end
lockdown, and blank-URL config fallback.
"""

from pathlib import Path

import pytest

from src.core.config import Settings
from src.core.exceptions import BadRequestError
from src.services.tables import (
    _safe_id,
    delete_table,
    document_dir,
    execute_sql,
    ingest_table,
    validate_sql,
)


# ---------------------------------------------------------------------------
# validate_sql: reject file-reading SQL
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT * FROM '/etc/hosts'",
        "SELECT * FROM '/etc/passwd' LIMIT 10",
        "select * from '/etc/hosts'",
        "SELECT * FROM\n'/etc/hosts'",
        "SELECT * FROM parquet_scan('/x')",
        "SELECT * FROM json_scan('/x')",
        "SELECT * FROM csv_scan('/x')",
        "SELECT * FROM sniff_csv('/x')",
        "SELECT * FROM iceberg_scan('/x')",
        "SELECT * FROM query_table('survey')",
        "SELECT * FROM read_csv_auto('/x')",
        "SELECT * FROM read_parquet('/x')",
        "SELECT * FROM glob('/etc/*')",
        "SELECT * FROM survey s JOIN '/etc/hosts' h ON true",
        "SELECT * FROM survey LEFT JOIN '/etc/hosts' ON true",
        "WITH t AS (SELECT * FROM '/etc/hosts') SELECT * FROM t",
    ],
)
def test_validate_sql_rejects_file_reads(sql: str) -> None:
    with pytest.raises(BadRequestError):
        validate_sql(sql, 50)


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT option, value FROM survey WHERE country = 'Japan'",
        "SELECT replace(country, 'HongKong', 'Hong Kong') FROM survey",
        "WITH t AS (SELECT * FROM survey WHERE metric = 'pct') SELECT * FROM t",
        "SELECT * FROM survey s JOIN survey u ON s.question = u.question",
        "SELECT question FROM survey WHERE option IN ('Total', 'Base n') LIMIT 5",
        "SELECT * FROM data WHERE Region = 'EU'",
    ],
)
def test_validate_sql_accepts_legitimate_queries(sql: str) -> None:
    wrapped = validate_sql(sql, 50)
    assert wrapped.lower().startswith(("select", "with"))


def test_validate_sql_still_rejects_semicolon_in_literal() -> None:
    # Existing (intentionally strict) behavior: any ';' is rejected, even
    # inside a string literal. Do not relax this.
    with pytest.raises(BadRequestError):
        validate_sql("SELECT * FROM survey WHERE question = 'a;b'", 50)


def test_validate_sql_rejects_write_and_multi_statement() -> None:
    for sql in (
        "DROP TABLE survey",
        "SELECT 1; SELECT 2",
        "COPY (SELECT * FROM survey) TO '/tmp/x.parquet'",
        "ATTACH '/tmp/x.db' AS x",
        "INSTALL httpfs",
        "SET enable_external_access=true",
    ):
        with pytest.raises(BadRequestError):
            validate_sql(sql, 50)


# ---------------------------------------------------------------------------
# Path traversal guards
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("bad", ["..", ".", "a..b", "../x", "a/../b", "", "  ", "a/b", "a\\b"])
def test_safe_id_rejects_traversal(bad: str) -> None:
    with pytest.raises(BadRequestError):
        _safe_id(bad, "document_id")


def test_safe_id_accepts_normal_ids() -> None:
    assert _safe_id("crosstab-1", "document_id") == "crosstab-1"
    assert _safe_id("doc_2.v3", "document_id") == "doc_2.v3"


def test_document_dir_rejects_traversal(tmp_path: Path) -> None:
    settings = Settings(tables_dir=str(tmp_path / "tables"), _env_file=None)
    with pytest.raises(BadRequestError):
        document_dir(settings, "g1", "..")
    with pytest.raises(BadRequestError):
        document_dir(settings, "..", "doc1")
    with pytest.raises(BadRequestError):
        document_dir(settings, "g1", ".")
    # A legitimate id resolves inside the root.
    dest = document_dir(settings, "g1", "doc1")
    assert dest.is_relative_to((tmp_path / "tables").resolve())


def test_delete_table_traversal_deletes_nothing(tmp_path: Path) -> None:
    root = tmp_path / "tables"
    settings = Settings(tables_dir=str(root), _env_file=None)
    ingest_table(
        settings,
        group_id="g1",
        document_id="doc1",
        rows=[{"question": "Age", "option": "21-34", "country": "Japan", "metric": "pct", "value": 0.2}],
        filename="x.xlsx",
    )
    victim = tmp_path / "victim.txt"
    victim.write_text("keep me", encoding="utf-8")
    for bad in ("..", ".", "a..b"):
        with pytest.raises(BadRequestError):
            delete_table(settings, "g1", bad)
        with pytest.raises(BadRequestError):
            delete_table(settings, bad, "doc1")
    assert victim.is_file()
    assert (root / "g1" / "doc1" / "table.parquet").is_file()


# ---------------------------------------------------------------------------
# execute_sql end-to-end (synchronous function)
# ---------------------------------------------------------------------------


@pytest.fixture()
def ingested(tmp_path: Path) -> Settings:
    settings = Settings(tables_dir=str(tmp_path / "tables"), _env_file=None)
    ingest_table(
        settings,
        group_id="g1",
        document_id="doc1",
        rows=[
            {"question": "Age", "option": "25-34", "country": "Japan", "cluster": 2, "metric": "pct", "value": 0.079},
            {"question": "Age", "option": "35-44", "country": "Japan", "cluster": 2, "metric": "pct", "value": 0.12},
        ],
        filename="x.xlsx",
    )
    return settings


def test_execute_sql_rejects_replacement_scan(ingested: Settings) -> None:
    for sql in (
        "SELECT * FROM '/etc/hosts'",
        "SELECT * FROM parquet_scan('/etc/hosts')",
        "SELECT * FROM survey s JOIN '/etc/hosts' h ON true",
    ):
        with pytest.raises(BadRequestError):
            execute_sql(ingested, group_id="g1", document_ids=["doc1"], sql=sql, limit=50)


def test_execute_sql_allows_legitimate_query(ingested: Settings) -> None:
    columns, rows = execute_sql(
        ingested,
        group_id="g1",
        document_ids=["doc1"],
        sql="SELECT option, value FROM survey WHERE country = 'Japan' ORDER BY value",
        limit=50,
    )
    assert columns == ["option", "value"]
    assert rows == [["25-34", 0.079], ["35-44", 0.12]]


def test_execute_sql_with_query_works(ingested: Settings) -> None:
    _columns, rows = execute_sql(
        ingested,
        group_id="g1",
        document_ids=["doc1"],
        sql="WITH t AS (SELECT * FROM survey WHERE metric = 'pct') SELECT count(*) FROM t",
        limit=50,
    )
    assert rows == [[2]]


def test_execute_sql_rejects_traversal_document_id(ingested: Settings) -> None:
    with pytest.raises(BadRequestError):
        execute_sql(
            ingested,
            group_id="g1",
            document_ids=[".."],
            sql="SELECT * FROM survey",
            limit=50,
        )


# ---------------------------------------------------------------------------
# Config: blank URL env values fall back to code defaults
# ---------------------------------------------------------------------------


def test_blank_llm_api_url_falls_back_to_default() -> None:
    settings = Settings(llm_api_url="", _env_file=None)
    assert settings.llm_api_url == "https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions"


def test_blank_embedding_and_reranker_urls_fall_back() -> None:
    settings = Settings(embedding_api_url="  ", reranker_api_url="", _env_file=None)
    assert settings.embedding_api_url == "https://aigc.bosch.com.cn/llmservice/api/v2/embeddings"
    assert settings.reranker_api_url == "https://aigc.bosch.com.cn/llmservice/api/v1/rerank"


def test_explicit_url_is_preserved() -> None:
    settings = Settings(llm_api_url="http://localhost:9999/v1/chat/completions", _env_file=None)
    assert settings.llm_api_url == "http://localhost:9999/v1/chat/completions"


def test_blank_url_from_env_falls_back(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_API_URL", "")
    settings = Settings(_env_file=None)
    assert settings.llm_api_url == "https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions"
