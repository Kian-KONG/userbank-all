import logging

logger = logging.getLogger(__name__)

HYBRID_CANDIDATE_K = 20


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

    final_top_k = top_k or settings.search_top_k
    use_hybrid = hybrid_enabled if hybrid_enabled is not None else True
    candidate_k = HYBRID_CANDIDATE_K

    if use_hybrid:
        results = qdrant.hybrid_search(
            group_id=group_id,
            dense_vector=vector,
            query_text=query,
            top_k=candidate_k,
            document_id=document_id if not document_ids else None,
            document_ids=document_ids,
        )
        # RRF fusion scores are rank-based (~0.01–0.5), not cosine similarity.
        # Never apply search_score_threshold here — it is cosine-scaled.
    else:
        results = qdrant.search(
            group_id=group_id,
            vector=vector,
            top_k=candidate_k,
            document_id=document_id if not document_ids else None,
            document_ids=document_ids,
        )
        if settings.search_score_threshold > 0:
            results = [
                r for r in results if r["score"] >= settings.search_score_threshold
            ]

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
            logger.warning("Rerank failed, returning Qdrant-ranked results: %s", exc)

    if not do_rerank:
        results = results[:final_top_k]
    elif len(results) > final_top_k:
        results = results[:final_top_k]

    return results
