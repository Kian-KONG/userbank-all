import logging
from unittest.mock import AsyncMock, MagicMock

import pytest

from src.core.config import Settings
from src.services.evidence import classify_evidence
from src.services.hybrid_search import hybrid_search

VECTOR_DIM = 1024
FAKE_VECTOR = [0.1] * VECTOR_DIM


def _hit(chunk_id: str, score: float, text: str = "hello world", **extra) -> dict:
    row = {
        "chunk_id": chunk_id,
        "document_id": "doc-1",
        "page_number": 1,
        "filename": "report.pdf",
        "text": text,
        "score": score,
        "metadata": {},
    }
    row.update(extra)
    return row


@pytest.fixture
def settings():
    return Settings(
        search_top_k=5,
        search_rerank_enabled=True,
        search_rerank_top_k=3,
        search_score_threshold=0.3,
        search_rerank_score_threshold=0.3,
    )


@pytest.fixture
def mock_deps():
    qdrant = MagicMock()
    qdrant.hybrid_search.return_value = [_hit("c1", 0.12)]
    qdrant.search.return_value = [_hit("c1", 0.9)]

    embedding = MagicMock()
    embedding.embed = AsyncMock(return_value=[FAKE_VECTOR])

    reranker = MagicMock()
    reranker.rerank = AsyncMock(side_effect=RuntimeError("rerank service unavailable"))

    return qdrant, embedding, reranker


def test_classify_evidence_labels():
    assert classify_evidence([]) == "abstain"
    assert classify_evidence([_hit("c1", 0.9, reranked=True)]) == "low_evidence"
    assert classify_evidence(
        [
            _hit("c1", 0.35, reranked=True),
            _hit("c2", 0.32, reranked=True),
        ]
    ) == "low_evidence"
    assert classify_evidence(
        [
            _hit("c1", 0.81, reranked=True),
            _hit("c2", 0.72, reranked=True),
        ]
    ) == "grounded"
    # RRF score must not count as quality.
    assert classify_evidence(
        [
            _hit("c1", 0.9, score_kind="rrf"),
            _hit("c2", 0.8, score_kind="rrf"),
        ]
    ) == "low_evidence"
    assert classify_evidence(
        [
            _hit("c1", 0.04, dense_score=0.81, score_kind="rrf"),
            _hit("c2", 0.03, dense_score=0.72, score_kind="rrf"),
        ]
    ) == "grounded"


@pytest.mark.asyncio
async def test_hybrid_search_returns_results_when_rerank_fails(
    settings, mock_deps, caplog
):
    qdrant, embedding, reranker = mock_deps

    with caplog.at_level(logging.WARNING):
        results = await hybrid_search(
            "hello",
            "g1",
            settings,
            qdrant,
            embedding,
            reranker,
        )

    assert len(results) >= 1
    assert results[0]["chunk_id"] == "c1"
    assert results[0]["text"] == "hello world"
    assert results[0]["dense_score"] == 0.9
    assert results[0]["score_kind"] == "rrf"
    qdrant.hybrid_search.assert_called_once()
    qdrant.search.assert_called_once()
    reranker.rerank.assert_awaited_once()
    assert any("Rerank failed" in record.message for record in caplog.records)


@pytest.mark.asyncio
async def test_dense_threshold_drops_low_cosine_hybrid_hits(settings, mock_deps):
    qdrant, embedding, reranker = mock_deps
    qdrant.hybrid_search.return_value = [_hit("weak", 0.2), _hit("strong", 0.15)]
    qdrant.search.return_value = [_hit("weak", 0.1), _hit("strong", 0.8)]

    results = await hybrid_search(
        "hello",
        "g1",
        settings,
        qdrant,
        embedding,
        reranker,
    )

    assert [row["chunk_id"] for row in results] == ["strong"]
    assert results[0]["dense_score"] == 0.8


@pytest.mark.asyncio
async def test_bm25_only_hits_survive_when_rerank_accepts(settings, mock_deps):
    qdrant, embedding, reranker = mock_deps
    reranker.rerank = AsyncMock(return_value=[{"index": 0, "relevance_score": 0.85}])
    qdrant.hybrid_search.return_value = [_hit("lexical", 0.04)]
    qdrant.search.return_value = [_hit("unrelated", 0.9)]

    results = await hybrid_search(
        "hello",
        "g1",
        settings,
        qdrant,
        embedding,
        reranker,
    )

    assert [row["chunk_id"] for row in results] == ["lexical"]
    assert results[0]["dense_score"] is None
    assert results[0]["score"] == 0.85
    assert results[0]["reranked"] is True


@pytest.mark.asyncio
async def test_bm25_only_hits_dropped_when_rerank_fails(settings, mock_deps):
    qdrant, embedding, reranker = mock_deps
    qdrant.hybrid_search.return_value = [_hit("lexical", 0.04), _hit("dense", 0.2)]
    qdrant.search.return_value = [_hit("dense", 0.8)]

    results = await hybrid_search(
        "hello",
        "g1",
        settings,
        qdrant,
        embedding,
        reranker,
    )

    assert [row["chunk_id"] for row in results] == ["dense"]
    assert results[0]["dense_score"] == 0.8


@pytest.mark.asyncio
async def test_rerank_default_threshold_drops_low_relevance(settings, mock_deps):
    qdrant, embedding, reranker = mock_deps
    reranker.rerank = AsyncMock(
        return_value=[
            {"index": 0, "relevance_score": 0.12},
            {"index": 1, "relevance_score": 0.91},
        ]
    )
    qdrant.hybrid_search.return_value = [_hit("a", 0.2), _hit("b", 0.1)]
    qdrant.search.return_value = [_hit("a", 0.7), _hit("b", 0.8)]

    results = await hybrid_search(
        "hello",
        "g1",
        settings,
        qdrant,
        embedding,
        reranker,
    )

    assert [row["chunk_id"] for row in results] == ["b"]
    assert results[0]["score"] == 0.91
    assert results[0]["score_kind"] == "rerank"
    assert results[0]["reranked"] is True


@pytest.mark.asyncio
async def test_rerank_threshold_filters_when_configured(settings, mock_deps):
    qdrant, embedding, reranker = mock_deps
    settings.search_rerank_score_threshold = 0.5
    reranker.rerank = AsyncMock(
        return_value=[
            {"index": 0, "relevance_score": 0.12},
            {"index": 1, "relevance_score": 0.91},
        ]
    )
    qdrant.hybrid_search.return_value = [_hit("a", 0.2), _hit("b", 0.1)]
    qdrant.search.return_value = [_hit("a", 0.7), _hit("b", 0.8)]

    results = await hybrid_search(
        "hello",
        "g1",
        settings,
        qdrant,
        embedding,
        reranker,
    )

    assert [row["chunk_id"] for row in results] == ["b"]
    assert results[0]["score"] == 0.91
