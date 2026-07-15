import httpx

from src.core.config import Settings


def _document_text(doc: str | dict) -> str:
    if isinstance(doc, str):
        return doc
    if isinstance(doc, dict):
        for key in ("text", "content", "document"):
            value = doc.get(key)
            if isinstance(value, str):
                return value
    raise ValueError("Unsupported document entry for rerank")


class RerankerService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def rerank(
        self,
        query: str,
        documents: list[str | dict],
        model: str | None = None,
        top_n: int | None = None,
    ) -> list[dict]:
        texts = [_document_text(doc) for doc in documents]
        if not texts:
            return []

        results = await self._rerank_api(query, texts, model)
        if top_n is not None and top_n > 0:
            return results[:top_n]
        return results

    async def _rerank_api(
        self,
        query: str,
        documents: list[str],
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

    async def probe(self) -> None:
        results = await self.rerank(
            "health check",
            ["document one", "document two"],
            top_n=2,
        )
        if not results:
            raise RuntimeError("Rerank probe returned no results")
