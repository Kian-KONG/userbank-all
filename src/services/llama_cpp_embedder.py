"""In-process Qwen3 embeddings via llama-cpp-python.

Canonical quant (prod + laptop ingest): official Q8_0 GGUF only.
Do not mix BF16 / Q6_K / other quants — vectors must stay comparable.
"""

from __future__ import annotations

import asyncio
import os
import threading
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from llama_cpp import Llama

from src.core.config import Settings

# Locked for online RAG and local ingest; keep hosts identical.
CANONICAL_EMBED_GGUF = "Qwen3-Embedding-0.6B-Q8_0.gguf"

_model: Llama | None = None
_model_path: str | None = None
_model_lock = threading.Lock()
_inference_lock = threading.Lock()


class LlamaCppEmbedderError(RuntimeError):
    pass


def resolve_model_path(settings: Settings) -> Path:
    path = Path(os.path.expanduser(settings.embed_model_path)).resolve()
    if not path.is_file():
        raise LlamaCppEmbedderError(f"Embedding GGUF not found: {path}")
    if path.name != CANONICAL_EMBED_GGUF:
        raise LlamaCppEmbedderError(
            f"Embedding GGUF must be {CANONICAL_EMBED_GGUF} (got {path.name}). "
            "Prod and laptop ingest share this Q8_0 file — do not use BF16/Q6_K."
        )
    return path


def get_llama(settings: Settings) -> Llama:
    global _model, _model_path

    path = str(resolve_model_path(settings))
    with _model_lock:
        if _model is not None and _model_path == path:
            return _model

        try:
            from llama_cpp import Llama
            import llama_cpp
        except ImportError as exc:
            raise LlamaCppEmbedderError(
                "llama-cpp-python is not installed. "
                'Run: pip install -e ".[embed]" -i https://pypi.tuna.tsinghua.edu.cn/simple'
            ) from exc

        n_batch = max(32, min(settings.embed_n_batch, settings.embed_n_ctx))
        _model = Llama(
            model_path=path,
            embedding=True,
            pooling_type=llama_cpp.LLAMA_POOLING_TYPE_LAST,
            n_ctx=settings.embed_n_ctx,
            n_batch=n_batch,
            n_ubatch=n_batch,
            n_threads=settings.embed_n_threads,
            n_gpu_layers=settings.embed_n_gpu_layers,
            verbose=False,
        )
        _model_path = path
        return _model


def embed_texts_sync(settings: Settings, texts: list[str]) -> list[list[float]]:
    if not texts:
        return []

    llm = get_llama(settings)
    with _inference_lock:
        result = llm.create_embedding(texts)
    items = result.get("data")
    if not isinstance(items, list):
        raise LlamaCppEmbedderError("create_embedding response missing data array")

    sorted_items = sorted(items, key=lambda item: item.get("index", 0))
    vectors: list[list[float]] = []
    for item in sorted_items:
        embedding = item.get("embedding")
        if not isinstance(embedding, list):
            raise LlamaCppEmbedderError("create_embedding response missing embedding vector")
        vectors.append(embedding)

    if len(vectors) != len(texts):
        raise LlamaCppEmbedderError(
            f"create_embedding returned {len(vectors)} vectors for {len(texts)} inputs",
        )
    return vectors


async def embed_texts_async(settings: Settings, texts: list[str]) -> list[list[float]]:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, embed_texts_sync, settings, texts)


def ping_model(settings: Settings) -> None:
    get_llama(settings)
