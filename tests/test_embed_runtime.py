from unittest.mock import AsyncMock, Mock, patch

import pytest

from src.services.embed_runtime import EmbedBackendError, embed_texts_async, ping_backend


@pytest.mark.asyncio
async def test_embed_runtime_uses_llama_cpp_backend():
    settings = Mock(embed_backend="llama_cpp")

    with patch(
        "src.services.llama_cpp_embedder.embed_texts_async",
        new_callable=AsyncMock,
        return_value=[[1.0] * 1024],
    ) as llama_embed:
        result = await embed_texts_async(settings, ["hello"])

    assert result == [[1.0] * 1024]
    llama_embed.assert_awaited_once_with(settings, ["hello"])


@pytest.mark.asyncio
async def test_embed_runtime_uses_openvino_backend():
    settings = Mock(embed_backend="openvino")

    with patch(
        "src.services.openvino_embedder.embed_texts_async",
        new_callable=AsyncMock,
        return_value=[[2.0] * 1024],
    ) as openvino_embed:
        result = await embed_texts_async(settings, ["hello"])

    assert result == [[2.0] * 1024]
    openvino_embed.assert_awaited_once_with(settings, ["hello"])


@pytest.mark.asyncio
async def test_embed_runtime_rejects_unknown_backend():
    settings = Mock(embed_backend="unknown")

    with pytest.raises(EmbedBackendError, match="unknown"):
        await embed_texts_async(settings, ["hello"])


def test_ping_backend_openvino():
    settings = Mock(embed_backend="openvino")

    with patch("src.services.openvino_embedder.ping_model") as ping_model:
        ping_backend(settings)

    ping_model.assert_called_once_with(settings)
