from src.core.config import Settings
from src.services.api_reranker import ApiRerankerError, rerank_uses_api, rerank_via_api
from src.services.llama_cpp_reranker import LlamaCppRerankerError, rerank_async


def _document_text(doc: str | dict) -> str:
    if isinstance(doc, str):
        return doc
    if isinstance(doc, dict):
        for key in ("text", "content", "document"):
            value = doc.get(key)
            if isinstance(value, str):
                return value
    raise ValueError("Unsupported document entry for rerank")


class RerankerError(RuntimeError):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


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
        del model  # API model name comes from settings; GGUF path is fallback only
        texts = [_document_text(doc) for doc in documents]
        if not texts:
            return []

        try:
            if rerank_uses_api(self._settings):
                scores = await rerank_via_api(self._settings, query, texts, top_n)
            else:
                scores = await rerank_async(self._settings, query, texts)
        except (LlamaCppRerankerError, ApiRerankerError) as exc:
            raise RerankerError(502, str(exc)) from exc

        results = [
            {"index": i, "relevance_score": score}
            for i, score in enumerate(scores)
        ]
        results.sort(key=lambda item: item["relevance_score"], reverse=True)
        if top_n is not None and top_n > 0:
            return results[:top_n]
        return results

    async def probe(self) -> None:
        results = await self.rerank(
            "health check",
            ["document one", "document two"],
            top_n=2,
        )
        if not results:
            raise RuntimeError("Rerank probe returned no results")
