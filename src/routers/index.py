from fastapi import APIRouter, Depends

from src.core.auth import verify_rag_secret
from src.core.config import Settings
from src.core.dependencies import (
    get_qdrant,
    get_embedding,
    get_bm25,
    get_settings,
)
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.index import (
    IndexChunkRequest,
    IndexChunkResponse,
    BatchIndexRequest,
    BatchIndexResponse,
    DeleteResponse,
)
from src.services.qdrant import QdrantService
from src.services.embedding import EmbeddingService
from src.services.bm25 import Bm25Service

router = APIRouter(
    prefix="/index",
    tags=["index"],
    dependencies=[Depends(verify_rag_secret)],
)


async def _index_single_chunk(
    *,
    body: IndexChunkRequest,
    settings: Settings,
    qdrant: QdrantService,
    embedding: EmbeddingService,
    bm25: Bm25Service,
) -> str:
    text = body.text.strip()
    if not text:
        raise BadRequestError("text is required")

    if body.vector is not None:
        if len(body.vector) != settings.vector_dimension:
            raise BadRequestError(
                f"vector dimension {len(body.vector)} does not match "
                f"expected {settings.vector_dimension}"
            )
        vector = body.vector
    else:
        vectors = await embedding.embed([text])
        if not vectors:
            raise ExternalServiceError("Embedding failed")
        vector = vectors[0]

    chunk_id = qdrant.upsert(
        group_id=body.group_id,
        document_id=body.document_id,
        page_number=body.page_number,
        text=text,
        vector=vector,
        chunk_id=body.chunk_id,
        filename=body.filename,
    )
    bm25.upsert(
        group_id=body.group_id,
        chunk_id=chunk_id,
        text=text,
        document_id=body.document_id,
        page_number=body.page_number,
        filename=body.filename,
    )
    return chunk_id


@router.post("/chunk", response_model=IndexChunkResponse)
async def index_chunk(
    body: IndexChunkRequest,
    settings: Settings = Depends(get_settings),
    qdrant: QdrantService = Depends(get_qdrant),
    embedding: EmbeddingService = Depends(get_embedding),
    bm25: Bm25Service = Depends(get_bm25),
):
    if not body.document_id or not body.group_id:
        raise BadRequestError("document_id and group_id are required")

    try:
        chunk_id = await _index_single_chunk(
            body=body,
            settings=settings,
            qdrant=qdrant,
            embedding=embedding,
            bm25=bm25,
        )
        return IndexChunkResponse(chunk_id=chunk_id, page_number=body.page_number)
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except Exception as e:
        raise ExternalServiceError(str(e))


@router.post("/batch", response_model=BatchIndexResponse)
async def index_batch(
    body: BatchIndexRequest,
    settings: Settings = Depends(get_settings),
    qdrant: QdrantService = Depends(get_qdrant),
    embedding: EmbeddingService = Depends(get_embedding),
    bm25: Bm25Service = Depends(get_bm25),
):
    if not body.document_id or not body.group_id:
        raise BadRequestError("document_id and group_id are required")
    if not body.chunks:
        raise BadRequestError("chunks is required")

    chunk_ids: list[str] = []
    try:
        for item in body.chunks:
            chunk_id = await _index_single_chunk(
                body=IndexChunkRequest(
                    document_id=body.document_id,
                    group_id=body.group_id,
                    page_number=item.page_number,
                    text=item.text,
                    chunk_id=item.chunk_id,
                    vector=item.vector,
                    filename=body.filename,
                ),
                settings=settings,
                qdrant=qdrant,
                embedding=embedding,
                bm25=bm25,
            )
            chunk_ids.append(chunk_id)
        return BatchIndexResponse(indexed=len(chunk_ids), chunk_ids=chunk_ids)
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except Exception as e:
        raise ExternalServiceError(str(e))


@router.delete("/{collection}/{document_id}", response_model=DeleteResponse)
async def delete_document(
    collection: str,
    document_id: str,
    qdrant: QdrantService = Depends(get_qdrant),
    bm25: Bm25Service = Depends(get_bm25),
):
    if not document_id:
        raise BadRequestError("document_id is required")
    try:
        qdrant_deleted = qdrant.delete_document(collection, document_id)
        bm25_removed = bm25.delete_document(collection, document_id)
        return DeleteResponse(deleted_count=max(qdrant_deleted, bm25_removed))
    except Exception as e:
        raise ExternalServiceError(str(e))
