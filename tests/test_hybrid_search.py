import logging
from unittest.mock import AsyncMock, MagicMock

import pytest

from src.core.config import Settings
from src.services.hybrid_search import hybrid_search

VECTOR_DIM = 1024
FAKE_VECTOR = [0.1] * VECTOR_DIM


@pytest.fixture
def settings():
    return Settings(
        search_top_k=5,
        search_rerank_enabled=True,
        search_rerank_top_k=3,
        search_score_threshold=0.0,
    )


@pytest.fixture
def mock_deps():
    qdrant = MagicMock()
    qdrant.search.return_value = [
        {
            "chunk_id": "c1",
            "document_id": "doc-1",
            "page_number": 1,
            "filename": "report.pdf",
            "text": "hello world",
            "score": 0.9,
            "metadata": {},
        }
    ]

    embedding = MagicMock()
    embedding.embed = AsyncMock(return_value=[FAKE_VECTOR])

    reranker = MagicMock()
    reranker.rerank = AsyncMock(side_effect=RuntimeError("rerank service unavailable"))

    bm25 = MagicMock()
    bm25.search.return_value = [
        {
            "chunk_id": "c1",
            "document_id": "doc-1",
            "page_number": 1,
            "filename": "report.pdf",
            "text": "hello world",
            "score": 1.5,
        }
    ]

    return qdrant, embedding, reranker, bm25


@pytest.mark.asyncio
async def test_hybrid_search_returns_results_when_rerank_fails(
    settings, mock_deps, caplog
):
    qdrant, embedding, reranker, bm25 = mock_deps

    with caplog.at_level(logging.WARNING):
        results = await hybrid_search(
            "hello",
            "g1",
            settings,
            qdrant,
            embedding,
            reranker,
            bm25,
        )

    assert len(results) >= 1
    assert results[0]["chunk_id"] == "c1"
    assert results[0]["text"] == "hello world"
    reranker.rerank.assert_awaited_once()
    assert any("Rerank failed" in record.message for record in caplog.records)
