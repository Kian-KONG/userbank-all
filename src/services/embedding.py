from src.core.config import Settings
from src.services.embed_text import clip_to_token_budget
from src.services.llama_cpp_embedder import LlamaCppEmbedderError, embed_texts_async
from src.services.qwen3_embedding import (
    InputType,
    l2_normalize,
    prepare_text,
    truncate_dim,
)


class EmbeddingError(RuntimeError):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


class EmbeddingService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def _batch_size(self) -> int:
        return max(1, int(self._settings.embed_max_batch_size))

    async def embed(
        self,
        texts: list[str],
        model: str | None = None,
        input_type: InputType = "document",
    ) -> list[list[float]]:
        del model  # logical name only; GGUF path comes from settings
        if not texts:
            return []

        batch_size = self._batch_size()
        vectors: list[list[float]] = []
        for batch_start in range(0, len(texts), batch_size):
            batch = texts[batch_start : batch_start + batch_size]
            vectors.extend(await self._embed_batch(batch, input_type))
        return vectors

    async def _embed_batch(
        self,
        texts: list[str],
        input_type: InputType = "document",
    ) -> list[list[float]]:
        clipped: list[str] = []
        # Leave room for instruction prefix; keep well under n_ctx for Metal stability.
        clip_tokens = max(256, min(7680, int(self._settings.embed_n_ctx) - 256))
        for i, text in enumerate(texts):
            clipped_text = clip_to_token_budget(text, max_tokens=clip_tokens)
            if not clipped_text:
                raise EmbeddingError(
                    400,
                    f"Paragraph {i} is empty after token clipping (original length {len(text)})",
                )
            clipped.append(clipped_text)

        prepared = [
            prepare_text(
                text,
                input_type=input_type,
                instruction=self._settings.qwen3_embed_instruction,
            )
            for text in clipped
        ]

        try:
            raw_vectors = await embed_texts_async(self._settings, prepared)
        except LlamaCppEmbedderError as exc:
            raise EmbeddingError(502, str(exc)) from exc

        vectors: list[list[float]] = []
        for embedding in raw_vectors:
            normalized = l2_normalize(embedding)
            vectors.append(
                truncate_dim(normalized, self._settings.vector_dimension),
            )
        return vectors

    async def probe(self) -> None:
        vectors = await self.embed(["health check probe"])
        if not vectors or len(vectors[0]) != self._settings.vector_dimension:
            raise RuntimeError("Embedding probe failed")
