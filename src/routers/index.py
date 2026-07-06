from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse

from src.services.qdrant_service import qdrant
from src.services.mineru_service import parse_pdf
from src.services.embedding_service import embed_texts

router = APIRouter(prefix="/index", tags=["index"])


@router.post("/document")
async def index_document(
    file: UploadFile = File(...),
    document_id: str = Form(...),
    group_id: str = Form(...),
):
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(400, "Empty file")
    if not document_id or not group_id:
        raise HTTPException(400, "document_id and group_id are required")

    try:
        result = await parse_pdf(pdf_bytes)
    except RuntimeError as e:
        raise HTTPException(502, str(e))

    pages = result["pages"]
    chunk_count = 0

    for page in pages:
        text = page["text"].strip()
        if not text:
            continue
        try:
            vectors = await embed_texts([text])
            if vectors:
                qdrant.upsert(group_id, document_id, page["page_number"], text, vectors[0])
                chunk_count += 1
        except Exception:
            continue

    return JSONResponse(
        {
            "document_id": document_id,
            "page_count": len(pages),
            "chunk_count": chunk_count,
        }
    )


@router.delete("/{collection}/{document_id}")
async def delete_document(collection: str, document_id: str):
    if not document_id:
        raise HTTPException(400, "document_id is required")
    try:
        deleted = qdrant.delete_document(collection, document_id)
        return JSONResponse({"deleted_count": deleted})
    except Exception as e:
        raise HTTPException(502, str(e))
