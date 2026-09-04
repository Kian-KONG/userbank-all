from __future__ import annotations

import httpx

from src.core.config import Settings

_DEFAULT_MODEL = "qwen3-rerank"


class ApiRerankerError(RuntimeError):
    pass


def _setting_str(settings: object, name: str) -> str:
    value = getattr(settings, name, "")
    return value.strip() if isinstance(value, str) else ""


def resolve_rerank_api_key(settings: object) -> str:
    return (
        _setting_str(settings, "reranker_api_key")
        or _setting_str(settings, "llm_api_key")
        or _setting_str(settings, "embedding_api_key")
    )


def rerank_uses_api(settings: object) -> bool:
    return bool(_setting_str(settings, "reranker_api_url") and resolve_rerank_api_key(settings))


def _parse_scores(data: object, doc_count: int) -> list[float]:
    payload = data if isinstance(data, dict) else {}
    results = payload.get("results")
    if results is None and isinstance(payload.get("output"), dict):
        results = payload["output"].get("results")
    if not isinstance(results, list):
        raise ApiRerankerError(f"Unexpected rerank response format: {data!r}")

    by_index: dict[int, float] = {}
    for item in results:
        if not isinstance(item, dict):
            continue
        index = item.get("index")
        score = item.get("relevance_score", item.get("score"))
        if index is None or score is None:
            continue
        by_index[int(index)] = float(score)
    return [by_index.get(i, 0.0) for i in range(doc_count)]


async def rerank_via_api(
    settings: Settings,
    query: str,
    documents: list[str],
    top_n: int | None = None,
) -> list[float]:
    url = _setting_str(settings, "reranker_api_url")
    api_key = resolve_rerank_api_key(settings)
    if not url or not api_key:
        raise ApiRerankerError("Rerank API URL or key is not configured")

    model = _setting_str(settings, "reranker_model") or _DEFAULT_MODEL
    if model.endswith(":0.6b"):
        model = _DEFAULT_MODEL
    limit = len(documents) if top_n is None or top_n <= 0 else min(top_n, len(documents))
    payload = {
        "model": model,
        "query": query,
        "documents": documents,
        "top_n": limit,
    }
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(url, json=payload, headers=headers)
        if response.is_error:
            body = response.text.strip()
            raise ApiRerankerError(
                f"Rerank API HTTP {response.status_code}: {body or response.reason_phrase}"
            )
        return _parse_scores(response.json(), len(documents))
