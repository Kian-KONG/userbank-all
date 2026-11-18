import logging

from fastapi import APIRouter, Depends
from starlette.concurrency import run_in_threadpool

from src.core.auth import verify_rag_secret
from src.core.config import Settings
from src.core.dependencies import get_settings
from src.core.exceptions import BadRequestError, ExternalServiceError, NotFoundError
from src.schemas.tables import (
    TableDeleteResponse,
    TableIngestRequest,
    TableIngestResponse,
    TableQueryRequest,
    TableQueryResponse,
)
from src.services.tables import delete_table, ingest_table, query_table

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/tables",
    tags=["tables"],
    dependencies=[Depends(verify_rag_secret)],
)


@router.post("/ingest", response_model=TableIngestResponse)
async def ingest(body: TableIngestRequest, settings: Settings = Depends(get_settings)):
    if not body.group_id or not body.document_id:
        raise BadRequestError("group_id and document_id are required")
    try:
        # Disk + DuckDB work is synchronous; keep it off the event loop so a
        # big ingest cannot stall /retrieve and /health on the single worker.
        result = await run_in_threadpool(
            ingest_table,
            settings,
            group_id=body.group_id,
            document_id=body.document_id,
            rows=body.rows,
            catalog=body.catalog,
            filename=body.filename,
            table_kind=body.table_kind,
            schema_text=body.schema_text,
            extra_tables=[extra.model_dump() for extra in body.extra_tables],
        )
        return TableIngestResponse(
            document_id=body.document_id,
            row_count=result["row_count"],
            catalog_count=result["catalog_count"],
            extra_row_count=result.get("extra_row_count", 0),
        )
    except (BadRequestError, NotFoundError):
        raise
    except Exception as exc:
        # Keep server paths / upstream bodies out of the HTTP response.
        logger.exception("table ingest failed")
        raise ExternalServiceError("table ingest failed") from exc


@router.post("/query", response_model=TableQueryResponse)
async def query(body: TableQueryRequest, settings: Settings = Depends(get_settings)):
    if not body.group_id:
        raise BadRequestError("group_id is required")
    if not (body.query or "").strip() and not (body.sql or "").strip():
        raise BadRequestError("query or sql is required")
    try:
        result = await query_table(
            settings,
            group_id=body.group_id,
            question=body.query,
            document_id=body.document_id,
            document_ids=body.document_ids,
            questions=body.questions,
            sql=body.sql,
            limit=body.limit,
            table_kind=body.table_kind,
        )
        return TableQueryResponse(**result)
    except (BadRequestError, NotFoundError):
        raise
    except Exception as exc:
        logger.exception("table query failed")
        raise ExternalServiceError("table query failed") from exc


@router.delete("/{group_id}/{document_id}", response_model=TableDeleteResponse)
async def delete(group_id: str, document_id: str, settings: Settings = Depends(get_settings)):
    if not group_id or not document_id:
        raise BadRequestError("group_id and document_id are required")
    try:
        deleted = await run_in_threadpool(delete_table, settings, group_id, document_id)
        return TableDeleteResponse(deleted=deleted)
    except BadRequestError:
        raise
    except Exception as exc:
        logger.exception("table delete failed")
        raise ExternalServiceError("table delete failed") from exc