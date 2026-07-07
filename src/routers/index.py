from fastapi import APIRouter, Depends, UploadFile, File, Form

from src.core.config import Settings
from src.core.dependencies import (
    get_qdrant,
    get_mineru,
    get_embedding,
    get_bm25,
    get_settings,
    get_corpus_indexer,
)
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.index import (
    IndexDocumentResponse,
    IndexChunkRequest,
    IndexChunkResponse,
    DeleteResponse,
)
from src.schemas.corpus import IndexCorpusRequest, IndexCorpusResponse, IndexedChunkInfo
from src.services.qdrant import QdrantService
from src.services.mineru import MineruService
from src.services.embedding import EmbeddingService
from src.services.bm25 import Bm25Service
from src.services.corpus_indexer import CorpusIndexerService

router = APIRouter(prefix="/index", tags=["index"])


@router.post("/document", response_model=IndexDocumentResponse)
async def index_document(
    file: UploadFile = File(...),
    document_id: str = Form(...),
    group_id: str = Form(...),
    qdrant: QdrantService = Depends(get_qdrant),
    mineru: MineruService = Depends(get_mineru),
    embedding: EmbeddingService = Depends(get_embedding),
    bm25: Bm25Service = Depends(get_bm25),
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
                chunk_id = qdrant.upsert(
                    group_id,
                    document_id,
                    page["page_number"],
                    text,
                    vectors[0],
                )
                bm25.upsert(
                    group_id,
                    chunk_id,
                    text,
                    document_id=document_id,
                    page_number=page["page_number"],
                )
                chunk_count += 1
        except Exception:
            continue

    return IndexDocumentResponse(
        document_id=document_id,
        page_count=len(pages),
        chunk_count=chunk_count,
    )


@router.post("/chunk", response_model=IndexChunkResponse)
async def index_chunk(
    body: IndexChunkRequest,
    settings: Settings = Depends(get_settings),
    qdrant: QdrantService = Depends(get_qdrant),
    embedding: EmbeddingService = Depends(get_embedding),
    bm25: Bm25Service = Depends(get_bm25),
):
    text = body.text.strip()
    if not text:
        raise BadRequestError("text is required")
    if not body.document_id or not body.group_id:
        raise BadRequestError("document_id and group_id are required")

    try:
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
        )
        bm25.upsert(
            group_id=body.group_id,
            chunk_id=chunk_id,
            text=text,
            document_id=body.document_id,
            page_number=body.page_number,
        )
        return IndexChunkResponse(chunk_id=chunk_id, page_number=body.page_number)
    except BadRequestError:
        raise
    except ExternalServiceError:
        raise
    except Exception as e:
        raise ExternalServiceError(str(e))


@router.post("/corpus", response_model=IndexCorpusResponse)
async def index_corpus(
    body: IndexCorpusRequest,
    settings: Settings = Depends(get_settings),
    indexer: CorpusIndexerService = Depends(get_corpus_indexer),
):
    if "nodes" not in body.corpus:
        raise BadRequestError("Invalid corpus: missing 'nodes'")
    if not body.document_id or not body.group_id:
        raise BadRequestError("document_id and group_id are required")
    if not settings.deepread_enabled:
        raise ExternalServiceError("DeepRead is disabled")
    try:
        result = await indexer.index_corpus(
            corpus=body.corpus,
            document_id=body.document_id,
            group_id=body.group_id,
        )
        return IndexCorpusResponse(
            document_id=result["document_id"],
            chunk_count=result["chunk_count"],
            node_count=result["node_count"],
            chunks=[IndexedChunkInfo(**c) for c in result.get("chunks", [])],
        )
    except BadRequestError:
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
