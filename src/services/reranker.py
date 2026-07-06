import httpx

from src.core.config import Settings


class RerankerService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def rerank(
        self,
        query: str,
        documents: list[dict],
        model: str | None = None,
    ) -> list[dict]:
        async with httpx.AsyncClient() as client:
            resp = await client.post(
                self._settings.reranker_api_url,
                json={
                    "query": query,
                    "documents": documents,
                    "model": model or self._settings.reranker_model,
                },
                headers={
                    "Authorization": f"Bearer {self._settings.reranker_api_key}",
                    "Content-Type": "application/json",
                },
                timeout=self._settings.reranker_timeout,
            )
            resp.raise_for_status()
            return resp.json()["results"]
