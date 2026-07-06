import httpx

from src.config import settings


async def rerank(
    query: str,
    documents: list[dict],
    model: str | None = None,
) -> list[dict]:
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            settings.reranker_api_url,
            json={
                "query": query,
                "documents": documents,
                "model": model or settings.reranker_model,
            },
            headers={
                "Authorization": f"Bearer {settings.reranker_api_key}",
                "Content-Type": "application/json",
            },
            timeout=120,
        )
        resp.raise_for_status()
        return resp.json()["results"]
