"""Dispatch embedding inference.

Supported backends: llama_cpp (recommended / production) and openvino (experimental).
"""

from __future__ import annotations

from src.core.config import Settings


class EmbedBackendError(RuntimeError):
    pass


async def embed_texts_async(settings: Settings, texts: list[str]) -> list[list[float]]:
    backend = settings.embed_backend.strip().lower()
    if backend == "openvino":
        from src.services.openvino_embedder import embed_texts_async as openvino_embed

        return await openvino_embed(settings, texts)
    if backend == "llama_cpp":
        from src.services.llama_cpp_embedder import embed_texts_async as llama_embed

        return await llama_embed(settings, texts)
    raise EmbedBackendError(
        f"Unknown EMBED_BACKEND={settings.embed_backend!r} (expected llama_cpp or openvino)",
    )


def ping_backend(settings: Settings) -> None:
    backend = settings.embed_backend.strip().lower()
    if backend == "openvino":
        from src.services.openvino_embedder import ping_model

        ping_model(settings)
        return
    if backend == "llama_cpp":
        from src.services.llama_cpp_embedder import ping_model

        ping_model(settings)
        return
    raise EmbedBackendError(
        f"Unknown EMBED_BACKEND={settings.embed_backend!r} (expected llama_cpp or openvino)",
    )
