import logging

from src.services.evidence import classify_evidence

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


def _attach_dense_scores(results: list[dict], dense_by_id: dict[str, float], score_kind: str) -> None:
    for row in results:
        chunk_id = row.get("chunk_id")
        if "dense_score" not in row:
            row["dense_score"] = dense_by_id.get(chunk_id) if chunk_id else None
        row["score_kind"] = score_kind
        row.setdefault("reranked", False)


def _apply_dense_threshold(results: list[dict], threshold: float) -> list[dict]:
    if threshold <= 0:
        return results
    kept: list[dict] = []
    for row in results:
        dense = row.get("dense_score")
        # BM25-only hits have no dense_score; keep them as rerank candidates.
        if dense is None or dense >= threshold:
            kept.append(row)
    return kept


def _drop_unvalidated_lexical(results: list[dict]) -> list[dict]:
    """Drop BM25-only hits that cannot be validated without a rerank score."""
    return [row for row in results if row.get("dense_score") is not None]


def _apply_rerank_threshold(results: list[dict], threshold: float) -> list[dict]:
    if threshold <= 0:
        return results
    return [
        row
        for row in results
        if row.get("reranked") and (row.get("score") or 0) >= threshold
    ]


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
    # Same cap whether rerank succeeds, fails, or is disabled: never return
    # more than the caller asked for, nor more than the rerank budget.
    result_cap = min(final_top_k, settings.search_rerank_top_k)
    use_hybrid = hybrid_enabled if hybrid_enabled is not None else True
    candidate_k = HYBRID_CANDIDATE_K
    dense_kwargs = {
        "group_id": group_id,
        "vector": vector,
        "top_k": candidate_k,
        "document_id": document_id if not document_ids else None,
        "document_ids": document_ids,
    }

    dense_results = qdrant.search(**dense_kwargs)
    dense_by_id = {
        row["chunk_id"]: row["score"]
        for row in dense_results
        if row.get("chunk_id") is not None
    }

    if use_hybrid:
        results = qdrant.hybrid_search(
            group_id=group_id,
            dense_vector=vector,
            query_text=query,
            top_k=candidate_k,
            document_id=document_id if not document_ids else None,
            document_ids=document_ids,
        )
        _attach_dense_scores(results, dense_by_id, "rrf")
    else:
        results = dense_results
        for row in results:
            row["dense_score"] = row.get("score")
        _attach_dense_scores(results, dense_by_id, "cosine")

    # Cosine gate uses dense_score, never RRF rank fusion scores.
    results = _apply_dense_threshold(results, settings.search_score_threshold)

    do_rerank = (
        rerank_enabled if rerank_enabled is not None else settings.search_rerank_enabled
    )
    rerank_threshold = getattr(settings, "search_rerank_score_threshold", 0.0) or 0.0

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
                            results[idx]["score_kind"] = "rerank"
                            results[idx]["reranked"] = True
                results.sort(key=lambda r: r["score"], reverse=True)
                results = results[:result_cap]
                results = _apply_rerank_threshold(results, rerank_threshold)
            else:
                results = _drop_unvalidated_lexical(results)
        except Exception as exc:
            logger.warning("Rerank failed, returning Qdrant-ranked results: %s", exc)
            results = _drop_unvalidated_lexical(results)

    if not do_rerank:
        results = _drop_unvalidated_lexical(results)
    results = results[:result_cap]

    for row in results:
        row.setdefault("evidence", classify_evidence(results))

    return results
