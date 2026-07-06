import httpx

from src.config import settings


async def embed_texts(
    texts: list[str],
    model: str | None = None,
) -> list[list[float]]:
    async with httpx.AsyncClient() as client:
        resp = await client.post(
            settings.embedding_api_url,
            json={
                "input": texts,
                "model": model or settings.embedding_model,
            },
            headers={
                "Authorization": f"Bearer {settings.embedding_api_key}",
                "Content-Type": "application/json",
            },
            timeout=120,
        )
        resp.raise_for_status()
        data = resp.json()
        return [item["embedding"] for item in data["data"]]
