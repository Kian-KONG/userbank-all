import logging

logger = logging.getLogger(__name__)

RRF_K = 60
HYBRID_CANDIDATE_K = 20


def merge_results_rrf(
    bm25_results: list[dict],
    vector_results: list[dict],
    top_k: int = HYBRID_CANDIDATE_K,
) -> list[dict]:
    scores: dict[str, float] = {}
    meta: dict[str, dict] = {}

    for rank, result in enumerate(bm25_results):
        chunk_id = result["chunk_id"]
        scores[chunk_id] = scores.get(chunk_id, 0.0) + 1 / (RRF_K + rank + 1)
        meta.setdefault(chunk_id, result)

    for rank, result in enumerate(vector_results):
        chunk_id = result["chunk_id"]
        scores[chunk_id] = scores.get(chunk_id, 0.0) + 1 / (RRF_K + rank + 1)
        meta.setdefault(chunk_id, result)

    merged = sorted(scores.items(), key=lambda item: item[1], reverse=True)[:top_k]
    return [{**meta[chunk_id], "score": score} for chunk_id, score in merged]


def resolve_document_ids(
    document_id: str | None,
    document_ids: list[str] | None,
) -> list[str] | None:
    if document_ids:
        return document_ids
    if document_id:
        return [document_id]
    return None


async def hybrid_search(
    query: str,
    group_id: str,
    settings,
    qdrant,
    embedding,
    reranker,
    bm25,
    *,
    document_id: str | None = None,
    document_ids: list[str] | None = None,
    top_k: int | None = None,
    rerank_enabled: bool | None = None,
    hybrid_enabled: bool | None = True,
) -> list[dict]:
    from src.core.exceptions import ExternalServiceError

    vectors = await embedding.embed([query], input_type="query")
    if not vectors:
        raise ExternalServiceError("Embedding failed")
    vector = vectors[0]

    resolved_ids = resolve_document_ids(document_id, document_ids)
    final_top_k = top_k or settings.search_top_k

    use_hybrid = hybrid_enabled if hybrid_enabled is not None else True

    vector_results = qdrant.search(
        group_id=group_id,
        vector=vector,
        top_k=HYBRID_CANDIDATE_K,
        document_id=document_id if not document_ids else None,
        document_ids=document_ids,
    )

    if settings.search_score_threshold > 0:
        vector_results = [
            r for r in vector_results if r["score"] >= settings.search_score_threshold
        ]

    if use_hybrid:
        bm25_results = bm25.search(
            group_id=group_id,
            query=query,
            top_k=HYBRID_CANDIDATE_K,
            document_ids=resolved_ids,
        )
        results = merge_results_rrf(bm25_results, vector_results, HYBRID_CANDIDATE_K)
    else:
        results = vector_results[:HYBRID_CANDIDATE_K]

    do_rerank = (
        rerank_enabled if rerank_enabled is not None else settings.search_rerank_enabled
    )

    if do_rerank and results:
        rerank_docs = [{"text": r["text"]} for r in results]
        try:
            reranked = await reranker.rerank(query, rerank_docs)
            if reranked:
                for item in reranked:
                    idx = item.get("index")
                    if idx is not None and 0 <= idx < len(results):
                        score = item.get("relevance_score") or item.get("score")
                        if score is not None:
                            results[idx]["score"] = score
                results.sort(key=lambda r: r["score"], reverse=True)
                results = results[: settings.search_rerank_top_k]
        except Exception as exc:
            logger.warning("Rerank failed, returning RRF-ranked results: %s", exc)

    if not do_rerank:
        results = results[:final_top_k]
    elif len(results) > final_top_k:
        results = results[:final_top_k]

    return results
