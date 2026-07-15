from fastapi import APIRouter, Depends

from src.core.dependencies import get_reranker
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.rerank import RerankRequest, RerankResponse, RerankResult
from src.services.reranker import RerankerService

router = APIRouter(prefix="/rerank", tags=["rerank"])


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
    except Exception as e:
        raise ExternalServiceError(str(e))
