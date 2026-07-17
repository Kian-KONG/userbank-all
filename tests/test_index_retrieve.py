from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from src.core.config import Settings
from src.core.dependencies import get_bm25, get_embedding, get_qdrant, get_reranker
from src.main import app


VECTOR_DIM = 1024
FAKE_VECTOR = [0.1] * VECTOR_DIM


@pytest.fixture
def mock_services():
    qdrant = MagicMock()
    qdrant.upsert.side_effect = lambda **kwargs: kwargs.get("chunk_id") or "generated-chunk"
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
    reranker.rerank = AsyncMock(return_value=[])

    bm25 = MagicMock()
    bm25.upsert.return_value = None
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


@pytest.fixture
def client(mock_services):
    qdrant, embedding, reranker, bm25 = mock_services
    app.dependency_overrides[get_qdrant] = lambda: qdrant
    app.dependency_overrides[get_embedding] = lambda: embedding
    app.dependency_overrides[get_reranker] = lambda: reranker
    app.dependency_overrides[get_bm25] = lambda: bm25
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_batch_index_success(client, mock_services):
    qdrant, embedding, _, bm25 = mock_services
    payload = {
        "group_id": "g1",
        "document_id": "doc-1",
        "filename": "report.pdf",
        "chunks": [
            {
                "chunk_id": "c1",
                "page_number": 1,
                "text": "first chunk",
            },
            {
                "chunk_id": "c2",
                "page_number": 2,
                "text": "second chunk",
                "vector": FAKE_VECTOR,
            },
        ],
    }

    response = client.post("/api/v1/index/batch", json=payload)

    assert response.status_code == 200
    data = response.json()
    assert data["indexed"] == 2
    assert data["chunk_ids"] == ["c1", "c2"]
    assert qdrant.upsert.call_count == 2
    assert bm25.upsert.call_count == 2
    assert embedding.embed.await_count == 1


def test_batch_index_requires_chunks(client):
    response = client.post(
        "/api/v1/index/batch",
        json={"group_id": "g1", "document_id": "doc-1", "chunks": []},
    )
    assert response.status_code == 400


def test_retrieve_success(client, mock_services):
    qdrant, embedding, reranker, bm25 = mock_services
    payload = {
        "query": "hello",
        "group_id": "g1",
        "filters": {"document_ids": ["doc-1", "doc-2"]},
    }

    response = client.post("/api/v1/retrieve", json=payload)

    assert response.status_code == 200
    data = response.json()
    assert data["chunks"] == ["hello world"]
    assert len(data["citations"]) == 1
    assert data["citations"][0]["chunk_id"] == "c1"
    assert data["citations"][0]["filename"] == "report.pdf"
    embedding.embed.assert_awaited_once()
    qdrant.search.assert_called_once()
    bm25.search.assert_called_once()
    search_kwargs = qdrant.search.call_args.kwargs
    assert search_kwargs["document_ids"] == ["doc-1", "doc-2"]


def test_retrieve_rejects_empty_query(client):
    response = client.post(
        "/api/v1/retrieve",
        json={"query": "  ", "group_id": "g1"},
    )
    assert response.status_code == 400


def test_rag_secret_required_when_configured(mock_services, monkeypatch):
    from src.core.dependencies import get_settings

    qdrant, embedding, reranker, bm25 = mock_services
    secret_settings = Settings(rag_internal_secret="test-secret")

    def override_settings():
        return secret_settings

    app.dependency_overrides[get_qdrant] = lambda: qdrant
    app.dependency_overrides[get_embedding] = lambda: embedding
    app.dependency_overrides[get_reranker] = lambda: reranker
    app.dependency_overrides[get_bm25] = lambda: bm25
    app.dependency_overrides[get_settings] = override_settings

    with TestClient(app) as authed_client:
        denied = authed_client.post(
            "/api/v1/retrieve",
            json={"query": "hello", "group_id": "g1"},
        )
        assert denied.status_code == 401

        allowed = authed_client.post(
            "/api/v1/retrieve",
            json={"query": "hello", "group_id": "g1"},
            headers={"X-RAG-Secret": "test-secret"},
        )
        assert allowed.status_code == 200

    app.dependency_overrides.clear()


def test_health_does_not_require_secret(mock_services, monkeypatch):
    from src.core.dependencies import get_settings

    qdrant, embedding, reranker, bm25 = mock_services
    secret_settings = Settings(rag_internal_secret="test-secret")

    def override_settings():
        return secret_settings

    app.dependency_overrides[get_qdrant] = lambda: qdrant
    app.dependency_overrides[get_embedding] = lambda: embedding
    app.dependency_overrides[get_reranker] = lambda: reranker
    app.dependency_overrides[get_bm25] = lambda: bm25
    app.dependency_overrides[get_settings] = override_settings

    with TestClient(app) as test_client:
        response = test_client.get("/health")
        assert response.status_code == 200

    app.dependency_overrides.clear()
