import httpx

from src.core.config import Settings


class EmbeddingService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def embed(
        self, texts: list[str], model: str | None = None
    ) -> list[list[float]]:
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                self._settings.embedding_api_url,
                json={
                    "input": texts,
                    "model": model or self._settings.embedding_model,
                },
                headers={
                    "Authorization": f"Bearer {self._settings.embedding_api_key}",
                    "Content-Type": "application/json",
                },
                timeout=self._settings.embedding_timeout,
            )
            resp.raise_for_status()
            data = resp.json()
            return [item["embedding"] for item in data["data"]]
