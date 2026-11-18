import logging

from fastapi import APIRouter, Depends

from src.core.auth import verify_rag_secret
from src.core.dependencies import (
    get_settings,
    get_qdrant,
    get_embedding,
    get_reranker,
)
from src.core.config import Settings
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.retrieve import RetrieveRequest, RetrieveResponse, Citation
from src.services.qdrant import QdrantService
from src.services.embedding import EmbeddingService
from src.services.reranker import RerankerService
from src.services.evidence import classify_evidence
from src.services.hybrid_search import hybrid_search

logger = logging.getLogger(__name__)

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
                dense_score=r.get("dense_score"),
                score_kind=r.get("score_kind") or "rrf",
                reranked=bool(r.get("reranked")),
                metadata=r.get("metadata") or None,
            )
            for r in results
        ]
        return RetrieveResponse(
            chunks=[c.text for c in citations],
            citations=citations,
            evidence=classify_evidence(results),
            reranked=any(bool(r.get("reranked")) for r in results),
        )
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except Exception as e:
        logger.exception("retrieve failed")
        raise ExternalServiceError("retrieve failed") from e
