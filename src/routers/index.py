from fastapi import APIRouter, Depends, UploadFile, File, Form

from src.core.dependencies import get_qdrant, get_mineru, get_embedding
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.index import IndexDocumentResponse, DeleteResponse
from src.services.qdrant import QdrantService
from src.services.mineru import MineruService
from src.services.embedding import EmbeddingService

router = APIRouter(prefix="/index", tags=["index"])


@router.post("/document", response_model=IndexDocumentResponse)
async def index_document(
    file: UploadFile = File(...),
    document_id: str = Form(...),
    group_id: str = Form(...),
    qdrant: QdrantService = Depends(get_qdrant),
    mineru: MineruService = Depends(get_mineru),
    embedding: EmbeddingService = Depends(get_embedding),
):
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise BadRequestError("Empty file")
    if not document_id or not group_id:
        raise BadRequestError("document_id and group_id are required")

    try:
        result = await mineru.parse(pdf_bytes)
    except RuntimeError as e:
        raise ExternalServiceError(str(e))

    pages = result["pages"]
    chunk_count = 0

    for page in pages:
        text = page["text"].strip()
        if not text:
            continue
        try:
            vectors = await embedding.embed([text])
            if vectors:
                qdrant.upsert(
                    group_id, document_id, page["page_number"], text, vectors[0]
                )
                chunk_count += 1
        except Exception:
            continue

    return IndexDocumentResponse(
        document_id=document_id,
        page_count=len(pages),
        chunk_count=chunk_count,
    )


@router.delete("/{collection}/{document_id}", response_model=DeleteResponse)
async def delete_document(
    collection: str,
    document_id: str,
    qdrant: QdrantService = Depends(get_qdrant),
):
    if not document_id:
        raise BadRequestError("document_id is required")
    try:
        deleted = qdrant.delete_document(collection, document_id)
        return DeleteResponse(deleted_count=deleted)
    except Exception as e:
        raise ExternalServiceError(str(e))
