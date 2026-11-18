"""Regression tests for the remaining review fixes.

Covers: merged generic extras (M2), atomic ingest (M3), dirty-row 400s (M4),
readiness probe caching (M6), normalized error responses (M9), EmbeddingError
status mapping (L4), corrupt catalog JSON (L9), and the unified top_k cap (L6).
"""

import json
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from fastapi.testclient import TestClient

from src.core.config import Settings
from src.core.dependencies import get_embedding, get_qdrant, get_reranker, get_settings
from src.core.exceptions import BadRequestError
from src.main import app
from src.services import tables as tables_service
from src.services.embedding import EmbeddingError
from src.services.hybrid_search import hybrid_search
from src.services.tables import (
    GENERIC_CATALOG,
    GENERIC_PARQUET,
    TABLE_PARQUET,
    _load_catalogs,
    execute_sql,
    generate_sql,
    ingest_table,
)

SURVEY_ROW = {
    "question": "Age",
    "option": "25-34",
    "country": "Japan",
    "cluster": 2,
    "metric": "pct",
    "value": 0.079,
}


def _settings(tmp_path: Path) -> Settings:
    return Settings(tables_dir=str(tmp_path / "tables"), _env_file=None)


def _ingest_survey(settings: Settings, document_id: str = "doc1", **kwargs) -> None:
    ingest_table(
        settings,
        group_id="g1",
        document_id=document_id,
        rows=[dict(SURVEY_ROW)],
        filename="x.xlsx",
        **kwargs,
    )


# ---------------------------------------------------------------------------
# M2: multiple generic extras are merged, not overwritten
# ---------------------------------------------------------------------------


def test_multiple_generic_extras_are_merged(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    result = ingest_table(
        settings,
        group_id="g1",
        document_id="mixed-1",
        rows=[dict(SURVEY_ROW)],
        filename="mixed.xlsx",
        table_kind="survey",
        extra_tables=[
            {
                "table_kind": "generic",
                "rows": [{"sheet": "Sales", "excel_row": 2, "Region": "EU", "Units": 10}],
                "catalog": [{"sheet": "Sales", "sql_columns": ["Region", "Units"]}],
            },
            {
                "table_kind": "generic",
                "rows": [{"sheet": "Stock", "excel_row": 2, "Region": "US", "Units": 7}],
                "catalog": [{"sheet": "Stock", "sql_columns": ["Region", "Units"]}],
            },
        ],
    )
    assert result["extra_row_count"] == 2
    _columns, rows = execute_sql(
        settings,
        group_id="g1",
        document_ids=["mixed-1"],
        sql="SELECT Region, Units FROM data ORDER BY Region",
        limit=50,
        table_kind="generic",
    )
    assert rows == [["EU", 10], ["US", 7]] or rows == [["EU", 10.0], ["US", 7.0]]
    dest = tmp_path / "tables" / "g1" / "mixed-1"
    catalog = json.loads((dest / GENERIC_CATALOG).read_text(encoding="utf-8"))
    assert [entry["sheet"] for entry in catalog] == ["Sales", "Stock"]
    meta = json.loads((dest / "meta.json").read_text(encoding="utf-8"))
    assert len(meta["extra_tables"]) == 1
    assert meta["extra_tables"][0]["row_count"] == 2


def test_single_generic_extra_keeps_explicit_schema(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    schema = "Table data (\n  Region VARCHAR,\n  Units DOUBLE\n)\n"
    _ingest_survey(
        settings,
        extra_tables=[
            {
                "table_kind": "generic",
                "rows": [{"sheet": "Sales", "Region": "EU", "Units": 10}],
                "schema_text": schema,
            }
        ],
    )
    meta = json.loads(
        (tmp_path / "tables" / "g1" / "doc1" / "meta.json").read_text(encoding="utf-8")
    )
    assert meta["extra_tables"][0]["schema_text"] == schema.strip()


# ---------------------------------------------------------------------------
# M3: ingest is atomic — a mid-write failure keeps the previous table intact
# ---------------------------------------------------------------------------


def test_ingest_failure_keeps_previous_data_and_meta(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = _settings(tmp_path)
    _ingest_survey(
        settings,
        extra_tables=[
            {
                "table_kind": "generic",
                "rows": [{"sheet": "Sales", "Region": "EU", "Units": 10}],
            }
        ],
    )
    dest = tmp_path / "tables" / "g1" / "doc1"
    before = {name: (dest / name).read_bytes() for name in sorted(p.name for p in dest.iterdir())}

    real_write = tables_service._write_parquet
    calls = {"n": 0}

    def flaky_write(parquet: Path, rows: list[dict]) -> None:
        calls["n"] += 1
        if calls["n"] == 2:
            raise RuntimeError("disk exploded")
        real_write(parquet, rows)

    monkeypatch.setattr(tables_service, "_write_parquet", flaky_write)
    with pytest.raises(RuntimeError, match="disk exploded"):
        ingest_table(
            settings,
            group_id="g1",
            document_id="doc1",
            rows=[dict(SURVEY_ROW, value=0.5)],
            filename="new.xlsx",
            extra_tables=[
                {
                    "table_kind": "generic",
                    "rows": [{"sheet": "Sales", "Region": "US", "Units": 99}],
                }
            ],
        )
    after = {name: (dest / name).read_bytes() for name in sorted(p.name for p in dest.iterdir())}
    assert after == before
    assert not list(dest.parent.glob(".tmp-*"))
    assert not list(dest.parent.glob(".bak-*"))


def test_ingest_failure_on_first_write_leaves_no_document(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = _settings(tmp_path)

    def broken_write(parquet: Path, rows: list[dict]) -> None:
        raise RuntimeError("disk exploded")

    monkeypatch.setattr(tables_service, "_write_parquet", broken_write)
    with pytest.raises(RuntimeError):
        _ingest_survey(settings, document_id="fresh-1")
    group_dir = tmp_path / "tables" / "g1"
    assert not (group_dir / "fresh-1").exists()
    assert not list(group_dir.glob(".tmp-*"))


def test_reingest_replaces_generic_extras(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    _ingest_survey(
        settings,
        extra_tables=[
            {"table_kind": "generic", "rows": [{"sheet": "Sales", "Region": "EU"}]}
        ],
    )
    _ingest_survey(settings)  # no extras this time
    dest = tmp_path / "tables" / "g1" / "doc1"
    assert (dest / TABLE_PARQUET).is_file()
    assert not (dest / GENERIC_PARQUET).exists()
    assert not (dest / GENERIC_CATALOG).exists()


# ---------------------------------------------------------------------------
# M4: dirty rows are 400s, not 502s
# ---------------------------------------------------------------------------


def test_invalid_cluster_raises_bad_request(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    with pytest.raises(BadRequestError, match="cluster"):
        ingest_table(
            settings,
            group_id="g1",
            document_id="doc1",
            rows=[dict(SURVEY_ROW, cluster="not-a-number")],
            filename="x.xlsx",
        )


def test_invalid_excel_row_becomes_null(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    ingest_table(
        settings,
        group_id="g1",
        document_id="gen-1",
        rows=[
            {"sheet": "S", "excel_row": 2, "Region": "EU"},
            {"sheet": "S", "excel_row": "oops", "Region": "US"},
        ],
        filename="x.xlsx",
        table_kind="generic",
    )
    _columns, rows = execute_sql(
        settings,
        group_id="g1",
        document_ids=["gen-1"],
        sql="SELECT Region, excel_row FROM data ORDER BY Region",
        limit=50,
        table_kind="generic",
    )
    assert rows == [["EU", 2], ["US", None]]


# ---------------------------------------------------------------------------
# M6: readiness probes are cached for the TTL
# ---------------------------------------------------------------------------


@pytest.fixture
def ready_client(monkeypatch: pytest.MonkeyPatch):
    import src.main as main_module

    monkeypatch.setattr(main_module, "_ready_cache", None)
    qdrant = MagicMock()
    embedding = MagicMock()
    embedding.probe = AsyncMock()
    reranker = MagicMock()
    reranker.probe = AsyncMock()
    # health_ready builds services from the module-level settings directly,
    # so patch the factories instead of using dependency overrides.
    monkeypatch.setattr(main_module, "get_qdrant", lambda _settings: qdrant)
    monkeypatch.setattr(main_module, "get_embedding", lambda _settings: embedding)
    monkeypatch.setattr(main_module, "get_reranker", lambda _settings: reranker)
    with TestClient(app) as client:
        yield client, qdrant, embedding, reranker


def test_readiness_probes_cached_within_ttl(ready_client) -> None:
    client, qdrant, embedding, reranker = ready_client
    first = client.get("/health/ready")
    second = client.get("/health/ready")
    assert first.status_code == second.status_code == 200
    assert first.json()["checks"] == second.json()["checks"]
    assert qdrant.ping.call_count == 1
    assert embedding.probe.await_count == 1
    assert reranker.probe.await_count == 1


def test_readiness_reprobes_after_ttl(ready_client, monkeypatch: pytest.MonkeyPatch) -> None:
    import src.main as main_module

    client, qdrant, embedding, reranker = ready_client
    assert client.get("/health/ready").status_code == 200
    ts, checks = main_module._ready_cache
    monkeypatch.setattr(
        main_module, "_ready_cache", (ts - main_module.READY_PROBE_TTL_S - 1, checks)
    )
    assert client.get("/health/ready").status_code == 200
    assert qdrant.ping.call_count == 2
    assert embedding.probe.await_count == 2
    assert reranker.probe.await_count == 2


def test_readiness_failure_is_cached_and_generic(ready_client) -> None:
    client, _qdrant, embedding, _reranker = ready_client
    embedding.probe = AsyncMock(side_effect=RuntimeError("secret internal detail"))
    first = client.get("/health/ready")
    second = client.get("/health/ready")
    assert first.status_code == second.status_code == 503
    assert first.json()["checks"]["embedding"] == "unavailable"
    assert "secret" not in first.text
    assert embedding.probe.await_count == 1


# ---------------------------------------------------------------------------
# M9: unexpected errors are normalized; business 400s keep their message
# ---------------------------------------------------------------------------


@pytest.fixture
def api_client(tmp_path: Path):
    settings = Settings(tables_dir=str(tmp_path / "tables"), _env_file=None)
    qdrant = MagicMock()
    embedding = MagicMock()
    reranker = MagicMock()
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_qdrant] = lambda: qdrant
    app.dependency_overrides[get_embedding] = lambda: embedding
    app.dependency_overrides[get_reranker] = lambda: reranker
    with TestClient(app) as client:
        yield client, settings, embedding
    app.dependency_overrides.clear()


def test_ingest_unexpected_error_is_normalized(api_client, monkeypatch) -> None:
    client, _settings_obj, _embedding = api_client

    def boom(*args, **kwargs):
        raise RuntimeError("/srv/secret/path leaked")

    monkeypatch.setattr("src.routers.tables.ingest_table", boom)
    response = client.post(
        "/api/v1/tables/ingest",
        json={"group_id": "g1", "document_id": "doc1", "rows": [{"question": "q"}]},
    )
    assert response.status_code == 502
    assert response.json()["detail"] == "table ingest failed"
    assert "/srv/secret" not in response.text


def test_query_unexpected_error_is_normalized(api_client, monkeypatch) -> None:
    client, _settings_obj, _embedding = api_client

    async def boom(*args, **kwargs):
        raise RuntimeError("upstream body with /internal/path")

    monkeypatch.setattr("src.routers.tables.query_table", boom)
    response = client.post(
        "/api/v1/tables/query",
        json={"group_id": "g1", "query": "q"},
    )
    assert response.status_code == 502
    assert response.json()["detail"] == "table query failed"
    assert "/internal/path" not in response.text


def test_ingest_business_bad_request_message_is_kept(api_client) -> None:
    client, _settings_obj, _embedding = api_client
    response = client.post(
        "/api/v1/tables/ingest",
        json={"group_id": "..", "document_id": "doc1", "rows": [{"question": "q"}]},
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "invalid group_id"


def test_retrieve_unexpected_error_is_normalized(api_client, monkeypatch) -> None:
    client, _settings_obj, embedding = api_client
    embedding.embed = AsyncMock(side_effect=RuntimeError("internal detail /etc/path"))
    response = client.post("/api/v1/retrieve", json={"query": "hello", "group_id": "g1"})
    assert response.status_code == 502
    assert response.json()["detail"] == "retrieve failed"
    assert "/etc/path" not in response.text


@pytest.mark.asyncio
async def test_generate_sql_upstream_error_is_truncated_and_redacted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = Settings(llm_api_key="test-key", _env_file=None)
    long_body = (
        '{"error": "bad key", "api_key": "sk-supersecretvalue123", '
        '"authorization": "Bearer abcdef123456", "detail": "' + "x" * 5000 + '"}'
    )

    def handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(401, text=long_body)

    transport = httpx.MockTransport(handler)
    real_client = httpx.AsyncClient

    class _Client:
        def __init__(self, *args, **kwargs):
            self._inner = real_client(transport=transport)

        async def __aenter__(self):
            return self._inner

        async def __aexit__(self, *args):
            await self._inner.aclose()
            return False

    monkeypatch.setattr("src.services.tables.httpx.AsyncClient", _Client)
    with pytest.raises(BadRequestError) as exc:
        await generate_sql(settings, question="q", catalog=[], questions=[])
    message = str(exc.value.message)
    assert message.startswith("SQL LLM HTTP 401:")
    assert len(message) < 300
    assert "sk-supersecretvalue123" not in message
    assert "abcdef123456" not in message
    assert "x" * 201 not in message


# ---------------------------------------------------------------------------
# L4: EmbeddingError 400 maps to HTTP 400, other codes to 502
# ---------------------------------------------------------------------------


def test_embed_bad_input_maps_to_400(api_client) -> None:
    client, _settings_obj, embedding = api_client
    embedding.embed = AsyncMock(side_effect=EmbeddingError(400, "Paragraph 0 is empty"))
    response = client.post("/api/v1/embeddings", json={"texts": ["hello"]})
    assert response.status_code == 400
    assert response.json()["detail"] == "Paragraph 0 is empty"


def test_embed_backend_error_maps_to_502(api_client) -> None:
    client, _settings_obj, embedding = api_client
    embedding.embed = AsyncMock(side_effect=EmbeddingError(502, "llama internals"))
    response = client.post("/api/v1/embeddings", json={"texts": ["hello"]})
    assert response.status_code == 502
    assert response.json()["detail"] == "embedding failed"
    assert "llama internals" not in response.text


def test_index_chunk_bad_embedding_input_maps_to_400(api_client) -> None:
    client, _settings_obj, embedding = api_client
    embedding.embed = AsyncMock(side_effect=EmbeddingError(400, "Paragraph 0 is empty"))
    response = client.post(
        "/api/v1/index/chunk",
        json={"group_id": "g1", "document_id": "doc1", "page_number": 1, "text": "hello"},
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Paragraph 0 is empty"


def test_index_batch_backend_embedding_error_maps_to_502(api_client) -> None:
    client, _settings_obj, embedding = api_client
    embedding.embed = AsyncMock(side_effect=EmbeddingError(502, "llama internals"))
    response = client.post(
        "/api/v1/index/batch",
        json={
            "group_id": "g1",
            "document_id": "doc1",
            "chunks": [{"chunk_id": "c1", "page_number": 1, "text": "hello"}],
        },
    )
    assert response.status_code == 502
    assert response.json()["detail"] == "index batch failed"


# ---------------------------------------------------------------------------
# L9: corrupt catalog JSON is skipped, not fatal
# ---------------------------------------------------------------------------


def test_corrupt_catalog_json_is_skipped(tmp_path: Path) -> None:
    settings = _settings(tmp_path)
    _ingest_survey(settings, document_id="good", catalog=[{"question": "Age"}])
    _ingest_survey(settings, document_id="bad", catalog=[{"question": "Other"}])
    bad_catalog = tmp_path / "tables" / "g1" / "bad" / "question_catalog.json"
    bad_catalog.write_text("{corrupt", encoding="utf-8")
    entries = _load_catalogs(settings, "g1", ["bad", "good"])
    assert entries == [{"question": "Age"}]


# ---------------------------------------------------------------------------
# L6: unified min(final_top_k, rerank_top_k) cap on every path
# ---------------------------------------------------------------------------


VECTOR = [0.1] * 1024


def _hit(chunk_id: str, score: float) -> dict:
    return {
        "chunk_id": chunk_id,
        "document_id": "doc-1",
        "text": f"text {chunk_id}",
        "score": score,
        "metadata": {},
    }


def _hybrid_deps(hits: list[dict], dense: list[dict], rerank_result):
    qdrant = MagicMock()
    qdrant.hybrid_search.return_value = [dict(h) for h in hits]
    qdrant.search.return_value = [dict(h) for h in dense]
    embedding = MagicMock()
    embedding.embed = AsyncMock(return_value=[VECTOR])
    reranker = MagicMock()
    if isinstance(rerank_result, Exception):
        reranker.rerank = AsyncMock(side_effect=rerank_result)
    else:
        reranker.rerank = AsyncMock(return_value=rerank_result)
    return qdrant, embedding, reranker


@pytest.mark.asyncio
async def test_top_k_cap_is_consistent_across_rerank_paths() -> None:
    settings = Settings(
        search_top_k=5,
        search_rerank_top_k=3,
        search_score_threshold=0.3,
        search_rerank_score_threshold=0.3,
        _env_file=None,
    )
    hits = [_hit(f"c{i}", 0.1) for i in range(5)]
    dense = [_hit(f"c{i}", 0.9 - i * 0.01) for i in range(5)]
    scores = [{"index": i, "relevance_score": 0.9 - i * 0.05} for i in range(5)]

    # rerank success
    qdrant, embedding, reranker = _hybrid_deps(hits, dense, scores)
    ok = await hybrid_search("q", "g1", settings, qdrant, embedding, reranker, top_k=5)
    # rerank failure
    qdrant, embedding, reranker = _hybrid_deps(hits, dense, RuntimeError("down"))
    failed = await hybrid_search("q", "g1", settings, qdrant, embedding, reranker, top_k=5)
    # rerank disabled
    qdrant, embedding, reranker = _hybrid_deps(hits, dense, scores)
    disabled = await hybrid_search(
        "q", "g1", settings, qdrant, embedding, reranker, top_k=5, rerank_enabled=False
    )
    assert len(ok) == len(failed) == len(disabled) == 3


@pytest.mark.asyncio
async def test_small_top_k_caps_rerank_success_path() -> None:
    settings = Settings(
        search_top_k=5,
        search_rerank_top_k=3,
        search_score_threshold=0.3,
        search_rerank_score_threshold=0.3,
        _env_file=None,
    )
    hits = [_hit(f"c{i}", 0.1) for i in range(5)]
    dense = [_hit(f"c{i}", 0.9 - i * 0.01) for i in range(5)]
    scores = [{"index": i, "relevance_score": 0.9 - i * 0.05} for i in range(5)]
    qdrant, embedding, reranker = _hybrid_deps(hits, dense, scores)
    results = await hybrid_search(
        "q", "g1", settings, qdrant, embedding, reranker, top_k=1
    )
    assert len(results) == 1
    assert results[0]["chunk_id"] == "c0"