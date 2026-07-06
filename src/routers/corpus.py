from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from src.config import settings
from src.services.deepread_service import generate_corpus, ask

router = APIRouter(prefix="/corpus", tags=["corpus"])


class GenerateRequest(BaseModel):
    markdown: str
    name: str = "doc"


class AskRequest(BaseModel):
    corpus: dict
    question: str
    retrieval: str = "bm25"
    neighbor_window: str = "1,-1"
    max_rounds: int = 12


@router.post("/generate")
async def generate(body: GenerateRequest):
    if not body.markdown.strip():
        raise HTTPException(400, "Empty markdown")
    if not settings.deepread_enabled:
        raise HTTPException(503, "DeepRead is disabled")
    try:
        corpus = await generate_corpus(body.markdown, body.name)
        return JSONResponse(corpus)
    except Exception as e:
        raise HTTPException(502, str(e))


@router.post("/ask")
async def ask_endpoint(body: AskRequest):
    if not body.question.strip():
        raise HTTPException(400, "Empty question")
    if "nodes" not in body.corpus:
        raise HTTPException(400, "Invalid corpus: missing 'nodes'")
    if not settings.deepread_enabled:
        raise HTTPException(503, "DeepRead is disabled")
    try:
        answer = await ask(
            body.corpus,
            body.question,
            body.retrieval,
            body.neighbor_window,
            body.max_rounds,
        )
        return JSONResponse({"answer": answer})
    except Exception as e:
        raise HTTPException(502, str(e))
