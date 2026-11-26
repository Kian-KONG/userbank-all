from unittest.mock import AsyncMock, Mock, patch

import pytest

from src.services.api_reranker import ApiRerankerError
from src.services.reranker import RerankerError, RerankerService


@pytest.mark.asyncio
async def test_reranker_service_sorts_by_score():
    settings = Mock(
        reranker_api_url="https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
        reranker_api_key="secret",
        reranker_model="qwen3-rerank",
    )
    service = RerankerService(settings)

    with patch(
        "src.services.reranker.rerank_via_api",
        new_callable=AsyncMock,
        return_value=[0.1, 0.9, 0.4],
    ) as rerank_api:
        results = await service.rerank("q", ["a", "b", "c"], top_n=2)

    rerank_api.assert_awaited_once()
    assert results == [
        {"index": 1, "relevance_score": 0.9},
        {"index": 2, "relevance_score": 0.4},
    ]


@pytest.mark.asyncio
async def test_reranker_service_maps_backend_errors():
    settings = Mock(
        reranker_api_url="https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
        reranker_api_key="secret",
        reranker_model="qwen3-rerank",
    )
    service = RerankerService(settings)

    with patch(
        "src.services.reranker.rerank_via_api",
        new_callable=AsyncMock,
        side_effect=ApiRerankerError("missing"),
    ):
        with pytest.raises(RerankerError) as exc:
            await service.rerank("q", ["a"])
    assert exc.value.status_code == 502


@pytest.mark.asyncio
async def test_reranker_service_always_uses_bosch_api():
    settings = Mock(
        reranker_api_url="https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
        reranker_api_key="secret",
        llm_api_key="",
        embedding_api_key="",
        reranker_model="qwen3-rerank",
    )
    service = RerankerService(settings)
    with patch(
        "src.services.reranker.rerank_via_api",
        new_callable=AsyncMock,
        return_value=[0.2, 0.8],
    ) as api:
        results = await service.rerank("q", ["a", "b"])

    api.assert_awaited_once()
    assert results == [
        {"index": 1, "relevance_score": 0.8},
        {"index": 0, "relevance_score": 0.2},
    ]
