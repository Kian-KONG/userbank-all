from fastapi import APIRouter, Depends

from src.core.auth import verify_rag_secret
from src.core.dependencies import get_embedding
from src.core.exceptions import BadRequestError, ExternalServiceError
from src.schemas.embed import EmbedRequest, EmbedResponse
from src.services.embedding import EmbeddingService

router = APIRouter(
    prefix="/embeddings",
    tags=["embeddings"],
    dependencies=[Depends(verify_rag_secret)],
)


@router.post("", response_model=EmbedResponse)
async def embed(
    body: EmbedRequest,
    embedding: EmbeddingService = Depends(get_embedding),
):
    if not body.texts:
        raise BadRequestError("Empty texts")
    try:
        embeddings = await embedding.embed(
            body.texts,
            body.model,
            input_type=body.input_type,
        )
        dim = len(embeddings[0]) if embeddings else 0
        return EmbedResponse(
            embeddings=embeddings,
            dimension=dim,
            model=body.model,
        )
    except Exception as e:
        raise ExternalServiceError(str(e))
