from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from src.services.embedding_service import embed_texts

router = APIRouter(prefix="/embeddings", tags=["embeddings"])


class EmbedRequest(BaseModel):
    texts: list[str]
    model: str | None = None


@router.post("")
async def embed(body: EmbedRequest):
    if not body.texts:
        raise HTTPException(400, "Empty texts")
    try:
        embeddings = await embed_texts(body.texts, body.model)
        dim = len(embeddings[0]) if embeddings else 0
        return JSONResponse(
            {
                "embeddings": embeddings,
                "dimension": dim,
                "model": body.model,
            }
        )
    except Exception as e:
        raise HTTPException(502, str(e))
