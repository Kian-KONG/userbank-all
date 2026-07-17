from fastapi import APIRouter, Depends

from src.core.auth import verify_rag_secret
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
from src.services.hybrid_search import hybrid_search

router = APIRouter(
    prefix="/search",
    tags=["search"],
    dependencies=[Depends(verify_rag_secret)],
)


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

    document_id = body.filters.get("document_id") if body.filters else None
    document_ids = body.filters.get("document_ids") if body.filters else None
    if document_ids and not isinstance(document_ids, list):
        raise BadRequestError("document_ids must be a list")

    try:
        results = await hybrid_search(
            query=body.query,
            group_id=body.collection,
            settings=settings,
            qdrant=qdrant,
            embedding=embedding,
            reranker=reranker,
            bm25=bm25,
            document_id=document_id if not document_ids else None,
            document_ids=document_ids,
            top_k=body.top_k,
            rerank_enabled=body.rerank_enabled,
            hybrid_enabled=body.hybrid_enabled,
        )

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
                    metadata={
                        **r.get("metadata", {}),
                        **({"filename": r["filename"]} if r.get("filename") else {}),
                    },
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
