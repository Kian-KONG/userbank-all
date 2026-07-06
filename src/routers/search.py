from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from src.config import settings
from src.services.qdrant_service import qdrant
from src.services.embedding_service import embed_texts
from src.services.reranker_service import rerank

router = APIRouter(prefix="/search", tags=["search"])


class SearchRequest(BaseModel):
    query: str
    collection: str
    filters: dict | None = None
    top_k: int | None = None
    rerank_enabled: bool | None = None


@router.post("")
async def search(body: SearchRequest):
    if not body.query.strip():
        raise HTTPException(400, "Empty query")
    if not body.collection:
        raise HTTPException(400, "collection is required")

    try:
        vectors = await embed_texts([body.query])
        if not vectors:
            raise HTTPException(502, "Embedding failed")
        vector = vectors[0]

        document_id = body.filters.get("document_id") if body.filters else None

        results = qdrant.search(
            group_id=body.collection,
            vector=vector,
            top_k=body.top_k or settings.search_top_k,
            document_id=document_id,
        )

        do_rerank = (
            body.rerank_enabled
            if body.rerank_enabled is not None
            else settings.search_rerank_enabled
        )
        if do_rerank and results:
            rerank_docs = [
                {"id": r["chunk_id"], "text": r["text"]} for r in results
            ]
            try:
                reranked = await rerank(body.query, rerank_docs)
                if reranked:
                    rerank_map = {r.get("id") or r.get("index"): r.get("relevance_score") or r.get("score") for r in reranked}
                    for r in results:
                        score = rerank_map.get(r["chunk_id"])
                        if score is not None:
                            r["score"] = score
                    results.sort(key=lambda r: r["score"], reverse=True)
                    results = results[: settings.search_rerank_top_k]
            except Exception:
                pass

        return JSONResponse({"results": results})
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(502, str(e))
