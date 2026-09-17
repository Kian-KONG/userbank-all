from fastapi import APIRouter, Depends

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
        result = ingest_table(
            settings,
            group_id=body.group_id,
            document_id=body.document_id,
            rows=body.rows,
            catalog=body.catalog,
            filename=body.filename,
            table_kind=body.table_kind,
            schema_text=body.schema_text,
        )
        return TableIngestResponse(
            document_id=body.document_id,
            row_count=result["row_count"],
            catalog_count=result["catalog_count"],
        )
    except (BadRequestError, NotFoundError):
        raise
    except Exception as exc:
        raise ExternalServiceError(str(exc)) from exc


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
        )
        return TableQueryResponse(**result)
    except (BadRequestError, NotFoundError):
        raise
    except Exception as exc:
        raise ExternalServiceError(str(exc)) from exc


@router.delete("/{group_id}/{document_id}", response_model=TableDeleteResponse)
async def delete(group_id: str, document_id: str, settings: Settings = Depends(get_settings)):
    if not group_id or not document_id:
        raise BadRequestError("group_id and document_id are required")
    try:
        deleted = delete_table(settings, group_id, document_id)
        return TableDeleteResponse(deleted=deleted)
    except BadRequestError:
        raise
    except Exception as exc:
        raise ExternalServiceError(str(exc)) from exc
