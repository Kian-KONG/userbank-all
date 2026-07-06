from fastapi import APIRouter, Depends

from src.core.config import Settings
from src.core.dependencies import get_settings, get_qdrant, get_embedding, get_reranker
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.search import SearchRequest, SearchResponse, SearchHit
from src.services.qdrant import QdrantService
from src.services.embedding import EmbeddingService
from src.services.reranker import RerankerService

router = APIRouter(prefix="/search", tags=["search"])


@router.post("", response_model=SearchResponse)
async def search(
    body: SearchRequest,
    settings: Settings = Depends(get_settings),
    qdrant: QdrantService = Depends(get_qdrant),
    embedding: EmbeddingService = Depends(get_embedding),
    reranker: RerankerService = Depends(get_reranker),
):
    if not body.query.strip():
        raise BadRequestError("Empty query")
    if not body.collection:
        raise BadRequestError("collection is required")

    try:
        vectors = await embedding.embed([body.query])
        if not vectors:
            raise ExternalServiceError("Embedding failed")
        vector = vectors[0]

        document_id = body.filters.get("document_id") if body.filters else None

        results = qdrant.search(
            group_id=body.collection,
            vector=vector,
            top_k=body.top_k or settings.search_top_k,
            document_id=document_id,
        )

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

        return SearchResponse(
            results=[SearchHit(**r) for r in results]
        )
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except Exception as e:
        raise ExternalServiceError(str(e))
