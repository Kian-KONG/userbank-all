from unittest.mock import AsyncMock, Mock, patch

import pytest

from src.services.llama_cpp_reranker import format_rerank_prompt
from src.services.reranker import RerankerError, RerankerService


def test_format_rerank_prompt_includes_query_and_document():
    prompt = format_rerank_prompt(
        "capital of china",
        "Beijing is the capital.",
        instruction="retrieve relevant passages",
    )
    assert "<Query>: capital of china" in prompt
    assert "<Document>: Beijing is the capital." in prompt
    assert "<Instruct>: retrieve relevant passages" in prompt
    assert prompt.endswith("<think>\n\n</think>\n\n")


@pytest.mark.asyncio
async def test_reranker_service_sorts_by_score():
    settings = Mock(
        reranker_model_path="/tmp/rerank.gguf",
        qwen3_rerank_instruction="test instruction",
    )
    service = RerankerService(settings)

    with patch(
        "src.services.reranker.rerank_async",
        new_callable=AsyncMock,
        return_value=[0.1, 0.9, 0.4],
    ) as rerank_async:
        results = await service.rerank("q", ["a", "b", "c"], top_n=2)

    rerank_async.assert_awaited_once()
    assert results == [
        {"index": 1, "relevance_score": 0.9},
        {"index": 2, "relevance_score": 0.4},
    ]


@pytest.mark.asyncio
async def test_reranker_service_maps_backend_errors():
    settings = Mock(
        reranker_model_path="/tmp/missing.gguf",
        qwen3_rerank_instruction="test",
    )
    service = RerankerService(settings)

    with patch(
        "src.services.reranker.rerank_async",
        new_callable=AsyncMock,
        side_effect=__import__(
            "src.services.llama_cpp_reranker", fromlist=["LlamaCppRerankerError"]
        ).LlamaCppRerankerError("missing"),
    ):
        with pytest.raises(RerankerError) as exc:
            await service.rerank("q", ["a"])
    assert exc.value.status_code == 502


@pytest.mark.asyncio
async def test_reranker_service_uses_bosch_api_when_url_and_key_are_set():
    settings = Mock(
        reranker_api_url="https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
        reranker_api_key="secret",
        llm_api_key="",
        embedding_api_key="",
        reranker_model="qwen3-rerank",
        reranker_model_path="/tmp/missing.gguf",
    )
    service = RerankerService(settings)
    with patch(
        "src.services.reranker.rerank_via_api",
        new_callable=AsyncMock,
        return_value=[0.2, 0.8],
    ) as api:
        with patch(
            "src.services.reranker.rerank_async",
            new_callable=AsyncMock,
        ) as gguf:
            results = await service.rerank("q", ["a", "b"])

    api.assert_awaited_once()
    gguf.assert_not_awaited()
    assert results == [
        {"index": 1, "relevance_score": 0.8},
        {"index": 0, "relevance_score": 0.2},
    ]
