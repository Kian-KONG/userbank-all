import logging

from fastapi import APIRouter, Depends

from src.core.auth import verify_rag_secret
from src.core.config import Settings
from src.core.dependencies import (
    get_qdrant,
    get_embedding,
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
from src.services.embedding import EmbeddingError, EmbeddingService

logger = logging.getLogger(__name__)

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

    # Dense + BM25 sparse vectors are both written inside Qdrant upsert.
    return qdrant.upsert(
        group_id=body.group_id,
        document_id=body.document_id,
        page_number=body.page_number,
        text=text,
        vector=vector,
        chunk_id=body.chunk_id,
        filename=body.filename,
        metadata=body.metadata,
    )


@router.post("/chunk", response_model=IndexChunkResponse)
async def index_chunk(
    body: IndexChunkRequest,
    settings: Settings = Depends(get_settings),
    qdrant: QdrantService = Depends(get_qdrant),
    embedding: EmbeddingService = Depends(get_embedding),
):
    if not body.document_id or not body.group_id:
        raise BadRequestError("document_id and group_id are required")

    try:
        chunk_id = await _index_single_chunk(
            body=body,
            settings=settings,
            qdrant=qdrant,
            embedding=embedding,
        )
        return IndexChunkResponse(chunk_id=chunk_id, page_number=body.page_number)
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except EmbeddingError as e:
        if e.status_code == 400:
            raise BadRequestError(e.detail) from e
        logger.exception("index chunk failed")
        raise ExternalServiceError("index chunk failed") from e
    except Exception as e:
        logger.exception("index chunk failed")
        raise ExternalServiceError("index chunk failed") from e


@router.post("/batch", response_model=BatchIndexResponse)
async def index_batch(
    body: BatchIndexRequest,
    settings: Settings = Depends(get_settings),
    qdrant: QdrantService = Depends(get_qdrant),
    embedding: EmbeddingService = Depends(get_embedding),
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
                    metadata=item.metadata,
                ),
                settings=settings,
                qdrant=qdrant,
                embedding=embedding,
            )
            chunk_ids.append(chunk_id)
        return BatchIndexResponse(indexed=len(chunk_ids), chunk_ids=chunk_ids)
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except EmbeddingError as e:
        if e.status_code == 400:
            raise BadRequestError(e.detail) from e
        logger.exception("index batch failed")
        raise ExternalServiceError("index batch failed") from e
    except Exception as e:
        logger.exception("index batch failed")
        raise ExternalServiceError("index batch failed") from e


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
        logger.exception("index delete failed")
        raise ExternalServiceError("index delete failed") from e
