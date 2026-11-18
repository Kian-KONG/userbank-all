import logging

from fastapi import APIRouter, Depends

from src.core.auth import verify_rag_secret
from src.core.dependencies import get_reranker
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.rerank import RerankRequest, RerankResponse, RerankResult
from src.services.reranker import RerankerError, RerankerService

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/rerank",
    tags=["rerank"],
    dependencies=[Depends(verify_rag_secret)],
)


@router.post("", response_model=RerankResponse)
async def rerank(
    body: RerankRequest,
    reranker: RerankerService = Depends(get_reranker),
):
    if not body.query.strip():
        raise BadRequestError("Empty query")
    if not body.documents:
        raise BadRequestError("Empty documents")
    try:
        results = await reranker.rerank(
            body.query,
            body.documents,
            body.model,
            top_n=body.top_n,
        )
        return RerankResponse(
            results=[RerankResult(**r) for r in results]
        )
    except RerankerError as e:
        logger.exception("rerank failed")
        raise ExternalServiceError("rerank failed") from e
    except Exception as e:
        logger.exception("rerank failed")
        raise ExternalServiceError("rerank failed") from e
