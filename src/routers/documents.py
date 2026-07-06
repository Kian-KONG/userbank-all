from fastapi import APIRouter, Depends, UploadFile, File

from src.core.dependencies import get_mineru
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.documents import ParseResponse, RenderResponse, MineruPage
from src.services.mineru import MineruService

router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("/parse", response_model=ParseResponse)
async def parse(
    file: UploadFile = File(...),
    mineru: MineruService = Depends(get_mineru),
):
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise BadRequestError("Empty file")
    try:
        return await mineru.parse(pdf_bytes)
    except RuntimeError as e:
        raise ExternalServiceError(str(e))


@router.post("/render", response_model=RenderResponse)
async def render(
    file: UploadFile = File(...),
    mineru: MineruService = Depends(get_mineru),
):
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise BadRequestError("Empty file")
    return await mineru.render(pdf_bytes)
