import httpx

from src.core.config import Settings
from src.services.embed_text import EMBED_MAX_BATCH_SIZE, clip_to_token_budget


class EmbeddingError(RuntimeError):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


class EmbeddingService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def embed(
        self, texts: list[str], model: str | None = None
    ) -> list[list[float]]:
        if not texts:
            return []

        vectors: list[list[float]] = []
        for batch_start in range(0, len(texts), EMBED_MAX_BATCH_SIZE):
            batch = texts[batch_start : batch_start + EMBED_MAX_BATCH_SIZE]
            vectors.extend(await self._embed_batch(batch, model))
        return vectors

    async def _embed_batch(
        self, texts: list[str], model: str | None = None
    ) -> list[list[float]]:
        clipped: list[str] = []
        for i, text in enumerate(texts):
            clipped_text = clip_to_token_budget(text)
            if not clipped_text:
                raise EmbeddingError(
                    400,
                    f"Paragraph {i} is empty after token clipping (original length {len(text)})",
                )
            clipped.append(clipped_text)

        async with httpx.AsyncClient() as client:
            resp = await client.post(
                self._settings.embedding_api_url,
                json={
                    "input": clipped,
                    "model": model or self._settings.embedding_model,
                    "dimensions": self._settings.vector_dimension,
                },
                headers={
                    "Authorization": f"Bearer {self._settings.embedding_api_key}",
                    "Content-Type": "application/json",
                },
                timeout=self._settings.embedding_timeout,
            )
            if resp.is_error:
                body = resp.text.strip()
                raise EmbeddingError(
                    resp.status_code,
                    f"Embedding API HTTP {resp.status_code}: {body or resp.reason_phrase}",
                )
            data = resp.json()
            return [item["embedding"] for item in data["data"]]
