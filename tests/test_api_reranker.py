import json
from unittest.mock import Mock, patch

import httpx
import pytest

from src.services.api_reranker import (
    ApiRerankerError,
    rerank_via_api,
    rerank_uses_api,
    resolve_rerank_api_key,
)

_RealAsyncClient = httpx.AsyncClient


def _client_with_transport(transport: httpx.MockTransport):
    class _Client:
        def __init__(self, *args, **kwargs):
            del args, kwargs
            self._inner = _RealAsyncClient(transport=transport)

        async def __aenter__(self):
            return self._inner

        async def __aexit__(self, *args):
            await self._inner.aclose()
            return False

    return _Client


def test_rerank_uses_api_when_url_and_key_present():
    settings = Mock(
        reranker_api_url="https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
        reranker_api_key="",
        llm_api_key="token",
        embedding_api_key="",
    )
    assert rerank_uses_api(settings) is True
    assert resolve_rerank_api_key(settings) == "token"


def test_rerank_uses_api_false_without_key():
    settings = Mock(
        reranker_api_url="https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
        reranker_api_key="",
        llm_api_key="",
        embedding_api_key="",
    )
    assert rerank_uses_api(settings) is False


@pytest.mark.asyncio
async def test_rerank_via_api_posts_bosch_payload_and_parses_results():
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("Authorization")
        captured["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "results": [
                    {"index": 1, "relevance_score": 0.91},
                    {"index": 0, "relevance_score": 0.12},
                ]
            },
        )

    settings = Mock(
        reranker_api_url="https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
        reranker_api_key="secret",
        llm_api_key="",
        embedding_api_key="",
        reranker_model="qwen3-rerank",
    )
    transport = httpx.MockTransport(handler)
    with patch("src.services.api_reranker.httpx.AsyncClient", _client_with_transport(transport)):
        scores = await rerank_via_api(settings, "heat pumps", ["alpha", "beta"], top_n=2)

    assert captured["url"] == "https://aigc.bosch.com.cn/llmservice/api/v1/rerank"
    assert captured["auth"] == "Bearer secret"
    assert captured["body"]["query"] == "heat pumps"
    assert captured["body"]["documents"] == ["alpha", "beta"]
    assert captured["body"]["model"] == "qwen3-rerank"
    assert scores == [0.12, 0.91]


@pytest.mark.asyncio
async def test_rerank_via_api_maps_http_errors():
    settings = Mock(
        reranker_api_url="https://aigc.bosch.com.cn/llmservice/api/v1/rerank",
        reranker_api_key="secret",
        llm_api_key="",
        embedding_api_key="",
        reranker_model="qwen3-rerank",
    )

    def handler(request: httpx.Request) -> httpx.Response:
        del request
        return httpx.Response(401, text="nope")

    transport = httpx.MockTransport(handler)
    with patch("src.services.api_reranker.httpx.AsyncClient", _client_with_transport(transport)):
        with pytest.raises(ApiRerankerError, match="401"):
            await rerank_via_api(settings, "q", ["a"])
