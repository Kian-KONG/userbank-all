from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from src.core.config import Settings
from src.core.dependencies import (
    get_embedding,
    get_qdrant,
    get_reranker,
    get_settings,
    get_vision,
)
from src.main import app

VECTOR_DIM = 1024
FAKE_VECTOR = [0.1] * VECTOR_DIM
SECRET = "test-secret"


@pytest.fixture
def mock_services():
    qdrant = MagicMock()
    embedding = MagicMock()
    embedding.embed = AsyncMock(return_value=[FAKE_VECTOR])
    reranker = MagicMock()
    reranker.rerank = AsyncMock(return_value=[{"index": 0, "relevance_score": 0.9}])
    vision = MagicMock()
    vision.describe_pages_with_downgrade = AsyncMock(return_value=["page description"])
    return qdrant, embedding, reranker, vision


@pytest.fixture
def secret_client(mock_services):
    qdrant, embedding, reranker, vision = mock_services
    secret_settings = Settings(rag_internal_secret=SECRET)

    app.dependency_overrides[get_qdrant] = lambda: qdrant
    app.dependency_overrides[get_embedding] = lambda: embedding
    app.dependency_overrides[get_reranker] = lambda: reranker
    app.dependency_overrides[get_vision] = lambda: vision
    app.dependency_overrides[get_settings] = lambda: secret_settings

    with TestClient(app) as client:
        yield client

    app.dependency_overrides.clear()


@pytest.mark.parametrize(
    ("method", "path", "json_body"),
    [
        ("post", "/api/v1/embeddings", {"texts": ["hello"]}),
        (
            "post",
            "/api/v1/rerank",
            {"query": "hello", "documents": ["doc one"]},
        ),
        (
            "post",
            "/api/v1/vision/describe-pages",
            {"pages": [{"page_number": 1, "image_base64": "aGVsbG8="}]},
        ),
        (
            "post",
            "/api/v1/tables/ingest",
            {"group_id": "g1", "document_id": "doc 1", "rows": [{"question": "q"}]},
        ),
    ],
)
def test_rag_secret_required_for_unprotected_routers(
    secret_client, method, path, json_body
):
    denied = secret_client.request(method, path, json=json_body)
    assert denied.status_code == 401

    allowed = secret_client.request(
        method,
        path,
        json=json_body,
        headers={"X-RAG-Secret": SECRET},
    )
    assert allowed.status_code != 401


@pytest.mark.parametrize("path", ["/health", "/health/ready"])
def test_health_endpoints_stay_open_with_secret(secret_client, path):
    response = secret_client.get(path)
    assert response.status_code != 401
