from fastapi import APIRouter, Depends

from src.core.auth import verify_rag_secret
from src.core.dependencies import (
    get_settings,
    get_qdrant,
    get_embedding,
    get_reranker,
    get_bm25,
)
from src.core.config import Settings
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.retrieve import RetrieveRequest, RetrieveResponse, Citation
from src.services.qdrant import QdrantService
from src.services.embedding import EmbeddingService
from src.services.reranker import RerankerService
from src.services.bm25 import Bm25Service
from src.services.hybrid_search import hybrid_search

router = APIRouter(
    prefix="/retrieve",
    tags=["retrieve"],
    dependencies=[Depends(verify_rag_secret)],
)


@router.post("", response_model=RetrieveResponse)
async def retrieve(
    body: RetrieveRequest,
    settings: Settings = Depends(get_settings),
    qdrant: QdrantService = Depends(get_qdrant),
    embedding: EmbeddingService = Depends(get_embedding),
    reranker: RerankerService = Depends(get_reranker),
    bm25: Bm25Service = Depends(get_bm25),
):
    if not body.query.strip():
        raise BadRequestError("Empty query")
    if not body.group_id:
        raise BadRequestError("group_id is required")

    document_id = None
    document_ids = None
    if body.filters:
        document_id = body.filters.document_id
        document_ids = body.filters.document_ids

    try:
        results = await hybrid_search(
            query=body.query,
            group_id=body.group_id,
            settings=settings,
            qdrant=qdrant,
            embedding=embedding,
            reranker=reranker,
            bm25=bm25,
            document_id=document_id,
            document_ids=document_ids,
            top_k=body.top_k,
            rerank_enabled=body.rerank_enabled,
            hybrid_enabled=body.hybrid_enabled,
        )

        citations = [
            Citation(
                chunk_id=r["chunk_id"],
                document_id=r.get("document_id"),
                page_number=r.get("page_number"),
                filename=r.get("filename"),
                text=r.get("text", ""),
                score=r.get("score", 0.0),
            )
            for r in results
        ]
        return RetrieveResponse(
            chunks=[c.text for c in citations],
            citations=citations,
        )
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except Exception as e:
        raise ExternalServiceError(str(e))
