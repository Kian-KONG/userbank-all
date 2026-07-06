from fastapi import APIRouter, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse

from src.services.mineru_service import parse_pdf, render_pdf

router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("/parse")
async def parse(file: UploadFile = File(...)):
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(400, "Empty file")
    try:
        result = await parse_pdf(pdf_bytes)
        return JSONResponse(result)
    except RuntimeError as e:
        raise HTTPException(502, str(e))


@router.post("/render")
async def render(file: UploadFile = File(...)):
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(400, "Empty file")
    result = await render_pdf(pdf_bytes)
    return JSONResponse(result)
