from unittest.mock import AsyncMock, Mock, patch

import pytest

from src.services.embedding import EmbeddingService


@pytest.mark.asyncio
async def test_embed_splits_requests_to_max_batch_size():
    settings = Mock(
        embedding_api_url="http://embedding.test/v1/embeddings",
        embedding_api_key="key",
        embedding_model="text-embedding-v3",
        embedding_timeout=30,
        vector_dimension=1024,
    )
    service = EmbeddingService(settings)

    with patch("src.services.embedding.httpx.AsyncClient") as client_cls:
        client = AsyncMock()
        client_cls.return_value.__aenter__.return_value = client

        async def fake_post(url, **kwargs):
            batch = kwargs["json"]["input"]
            response = Mock()
            response.is_error = False
            response.json.return_value = {
                "data": [{"embedding": [float(i)]} for i, _ in enumerate(batch)],
            }
            return response

        client.post.side_effect = fake_post

        vectors = await service.embed([f"text-{i}" for i in range(25)])

        assert len(vectors) == 25
        assert client.post.await_count == 3
        batch_sizes = [call.kwargs["json"]["input"] for call in client.post.await_args_list]
        assert batch_sizes == [[f"text-{i}" for i in range(10)], [f"text-{i}" for i in range(10, 20)], [f"text-{i}" for i in range(20, 25)]]
