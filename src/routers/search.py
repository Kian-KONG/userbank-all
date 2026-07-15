from fastapi import APIRouter, Depends

from src.core.config import Settings
from src.core.dependencies import (
    get_settings,
    get_qdrant,
    get_embedding,
    get_reranker,
    get_bm25,
)
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.search import SearchRequest, SearchResponse, SearchHit
from src.services.qdrant import QdrantService
from src.services.embedding import EmbeddingService
from src.services.reranker import RerankerService
from src.services.bm25 import Bm25Service

router = APIRouter(prefix="/search", tags=["search"])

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


@router.post("", response_model=SearchResponse)
async def search(
    body: SearchRequest,
    settings: Settings = Depends(get_settings),
    qdrant: QdrantService = Depends(get_qdrant),
    embedding: EmbeddingService = Depends(get_embedding),
    reranker: RerankerService = Depends(get_reranker),
    bm25: Bm25Service = Depends(get_bm25),
):
    if not body.query.strip():
        raise BadRequestError("Empty query")
    if not body.collection:
        raise BadRequestError("collection is required")

    try:
        vectors = await embedding.embed([body.query], input_type="query")
        if not vectors:
            raise ExternalServiceError("Embedding failed")
        vector = vectors[0]

        document_id = body.filters.get("document_id") if body.filters else None
        final_top_k = body.top_k or settings.search_top_k

        use_hybrid = (
            body.hybrid_enabled
            if body.hybrid_enabled is not None
            else True
        )

        vector_results = qdrant.search(
            group_id=body.collection,
            vector=vector,
            top_k=HYBRID_CANDIDATE_K,
            document_id=document_id,
        )

        if settings.search_score_threshold > 0:
            vector_results = [
                r
                for r in vector_results
                if r["score"] >= settings.search_score_threshold
            ]

        if use_hybrid:
            bm25_results = bm25.search(
                group_id=body.collection,
                query=body.query,
                top_k=HYBRID_CANDIDATE_K,
            )
            if document_id:
                bm25_results = [
                    r for r in bm25_results if r.get("document_id") == document_id
                ]
            results = merge_results_rrf(bm25_results, vector_results, HYBRID_CANDIDATE_K)
        else:
            results = vector_results[:HYBRID_CANDIDATE_K]

        do_rerank = (
            body.rerank_enabled
            if body.rerank_enabled is not None
            else settings.search_rerank_enabled
        )

        if do_rerank and results:
            rerank_docs = [{"text": r["text"]} for r in results]
            try:
                reranked = await reranker.rerank(body.query, rerank_docs)
                if reranked:
                    for item in reranked:
                        idx = item.get("index")
                        if idx is not None and 0 <= idx < len(results):
                            score = (
                                item.get("relevance_score")
                                or item.get("score")
                            )
                            if score is not None:
                                results[idx]["score"] = score
                    results.sort(key=lambda r: r["score"], reverse=True)
                    results = results[: settings.search_rerank_top_k]
            except Exception:
                pass

        if not do_rerank:
            results = results[:final_top_k]
        elif len(results) > final_top_k:
            results = results[:final_top_k]

        return SearchResponse(
            results=[
                SearchHit(
                    chunk_id=r["chunk_id"],
                    document_id=r.get("document_id"),
                    page_number=r.get("page_number"),
                    section_id=r.get("section_id"),
                    paragraph_index=r.get("paragraph_index"),
                    section_title=r.get("section_title"),
                    text=r.get("text", ""),
                    score=r.get("score", 0.0),
                    metadata=r.get("metadata", {}),
                )
                for r in results
            ]
        )
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except Exception as e:
        raise ExternalServiceError(str(e))
