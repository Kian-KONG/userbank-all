import logging

from fastapi import APIRouter, Depends

from src.core.auth import verify_rag_secret
from src.core.dependencies import get_vision
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.vision import VisionDescribeRequest, VisionDescribeResponse
from src.services.vision import VisionService

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/vision",
    tags=["vision"],
    dependencies=[Depends(verify_rag_secret)],
)


@router.post("/describe-pages", response_model=VisionDescribeResponse)
async def describe_pages(
    body: VisionDescribeRequest,
    vision: VisionService = Depends(get_vision),
):
    if not body.pages:
        raise BadRequestError("Empty pages")
    try:
        descriptions = await vision.describe_pages_with_downgrade(
            [page.model_dump() for page in body.pages]
        )
        return VisionDescribeResponse(descriptions=descriptions)
    except BadRequestError:
        raise
    except Exception as exc:
        logger.exception("vision describe failed")
        raise ExternalServiceError("vision describe failed") from exc
