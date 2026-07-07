from fastapi import APIRouter, Depends

from src.core.config import Settings
from src.core.dependencies import get_settings, get_deepread, get_corpus_indexer
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.corpus import (
    GenerateRequest,
    AskRequest,
    AskResponse,
    ReadSectionRequest,
    ReadSectionResponse,
    ReadSectionRef,
    ReadSectionParagraph,
)
from src.services.deepread import DeepReadService
from src.services.corpus_indexer import CorpusIndexerService

router = APIRouter(prefix="/corpus", tags=["corpus"])


@router.post("/generate")
async def generate(
    body: GenerateRequest,
    settings: Settings = Depends(get_settings),
    deepread: DeepReadService = Depends(get_deepread),
):
    if not body.markdown.strip():
        raise BadRequestError("Empty markdown")
    if not settings.deepread_enabled:
        raise ExternalServiceError("DeepRead is disabled")
    try:
        return await deepread.generate_corpus(body.markdown, body.name)
    except Exception as e:
        raise ExternalServiceError(str(e))


@router.post("/ask", response_model=AskResponse)
async def ask(
    body: AskRequest,
    settings: Settings = Depends(get_settings),
    deepread: DeepReadService = Depends(get_deepread),
):
    if not body.question.strip():
        raise BadRequestError("Empty question")
    if "nodes" not in body.corpus:
        raise BadRequestError("Invalid corpus: missing 'nodes'")
    if not settings.deepread_enabled:
        raise ExternalServiceError("DeepRead is disabled")
    try:
        answer = await deepread.ask(
            body.corpus,
            body.question,
            body.retrieval,
            body.neighbor_window,
            body.max_rounds,
        )
        return AskResponse(answer=answer)
    except Exception as e:
        raise ExternalServiceError(str(e))


@router.post("/read-section", response_model=ReadSectionResponse)
async def read_section(
    body: ReadSectionRequest,
    indexer: CorpusIndexerService = Depends(get_corpus_indexer),
):
    if not body.group_id or not body.doc_id or not body.section_id:
        raise BadRequestError("group_id, doc_id, and section_id are required")
    try:
        result = indexer.read_section(
            group_id=body.group_id,
            doc_id=body.doc_id,
            section_id=body.section_id,
            start_paragraph=body.start_paragraph,
            end_paragraph=body.end_paragraph,
        )
        ref = result.get("ref", {})
        return ReadSectionResponse(
            ok=result.get("ok", False),
            error=result.get("error"),
            ref=ReadSectionRef(
                doc_id=ref.get("doc_id", body.doc_id),
                node_id=ref.get("node_id", body.section_id),
                paragraph_indexes=ref.get("paragraph_indexes", []),
            ),
            paragraphs=[
                ReadSectionParagraph(**p) for p in result.get("paragraphs", [])
            ],
        )
    except Exception as e:
        raise ExternalServiceError(str(e))
