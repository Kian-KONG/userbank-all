from unittest.mock import AsyncMock, Mock, patch

import pytest

from src.services.embedding import EmbeddingService
from src.services.qwen3_embedding import EOS_TOKEN, prepare_text


@pytest.mark.asyncio
async def test_embed_splits_requests_to_max_batch_size():
    settings = Mock(
        embed_model_path="/tmp/model.gguf",
        embed_n_threads=4,
        embed_n_ctx=8192,
        embed_max_batch_size=10,
        vector_dimension=1024,
        qwen3_embed_instruction="test instruction",
    )
    service = EmbeddingService(settings)

    with patch(
        "src.services.embedding.embed_texts_async",
        new_callable=AsyncMock,
    ) as embed_texts_async:
        async def fake_embed(_settings, batch):
            return [[float(i + 1)] * 1024 for i, _ in enumerate(batch)]

        embed_texts_async.side_effect = fake_embed

        vectors = await service.embed([f"text-{i}" for i in range(25)])

        assert len(vectors) == 25
        assert embed_texts_async.await_count == 3
        batch_sizes = [call.args[1] for call in embed_texts_async.await_args_list]
        assert batch_sizes == [
            [f"text-{i}{EOS_TOKEN}" for i in range(10)],
            [f"text-{i}{EOS_TOKEN}" for i in range(10, 20)],
            [f"text-{i}{EOS_TOKEN}" for i in range(20, 25)],
        ]


@pytest.mark.asyncio
async def test_embed_uses_query_instruction_format():
    settings = Mock(
        embed_model_path="/tmp/model.gguf",
        embed_n_threads=4,
        embed_n_ctx=8192,
        embed_max_batch_size=16,
        vector_dimension=1024,
        qwen3_embed_instruction="test instruction",
    )
    service = EmbeddingService(settings)

    with patch(
        "src.services.embedding.embed_texts_async",
        new_callable=AsyncMock,
    ) as embed_texts_async:
        embed_texts_async.return_value = [[1.0] * 1024]
        await service.embed(["hello"], input_type="query")

    prepared = embed_texts_async.await_args.args[1][0]
    assert prepared == prepare_text("hello", input_type="query", instruction="test instruction")
