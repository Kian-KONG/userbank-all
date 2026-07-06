from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from src.services.reranker_service import rerank

router = APIRouter(prefix="/rerank", tags=["rerank"])


class RerankRequest(BaseModel):
    query: str
    documents: list[dict]
    model: str | None = None


@router.post("")
async def rerank_endpoint(body: RerankRequest):
    if not body.query.strip():
        raise HTTPException(400, "Empty query")
    if not body.documents:
        raise HTTPException(400, "Empty documents")
    try:
        results = await rerank(body.query, body.documents, body.model)
        return JSONResponse({"results": results})
    except Exception as e:
        raise HTTPException(502, str(e))
