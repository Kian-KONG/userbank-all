from fastapi import APIRouter, Depends

from src.core.config import Settings
from src.core.dependencies import get_settings, get_deepread
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.corpus import (
    GenerateRequest,
    AskRequest,
    AskResponse,
)
from src.services.deepread import DeepReadService

router = APIRouter(prefix="/corpus", tags=["corpus"])


@router.post("/generate")
async def generate(
    body: GenerateRequest,
    settings: Settings = Depends(get_settings),
    deepread: DeepReadService = Depends(get_deepread),
):
    if not body.markdown.strip():
        raise BadRequestError("Empty markdown")
    if not settings.deepread_enabled:
        raise ExternalServiceError("DeepRead is disabled")
    try:
        return await deepread.generate_corpus(body.markdown, body.name)
    except Exception as e:
        raise ExternalServiceError(str(e))


@router.post("/ask", response_model=AskResponse)
async def ask(
    body: AskRequest,
    settings: Settings = Depends(get_settings),
    deepread: DeepReadService = Depends(get_deepread),
):
    if not body.question.strip():
        raise BadRequestError("Empty question")
    if "nodes" not in body.corpus:
        raise BadRequestError("Invalid corpus: missing 'nodes'")
    if not settings.deepread_enabled:
        raise ExternalServiceError("DeepRead is disabled")
    try:
        answer = await deepread.ask(
            body.corpus,
            body.question,
            body.retrieval,
            body.neighbor_window,
            body.max_rounds,
        )
        return AskResponse(answer=answer)
    except Exception as e:
        raise ExternalServiceError(str(e))
