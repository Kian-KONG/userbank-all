"""In-process Qwen3-Reranker via llama-cpp-python (RANK pooling).

Uses the Voodisss GGUF conversion (cls.output.weight + chat template metadata).
Default file: Qwen3-Reranker-0.6B.Q8_0.gguf (~639MB).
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

_model: Llama | None = None
_model_path: str | None = None
_model_lock = threading.Lock()
_inference_lock = threading.Lock()

# Matches Qwen3-Reranker chat framing (also baked into the Voodisss GGUF template).
_SYSTEM = (
    "Judge whether the Document meets the requirements based on the Query and the "
    'Instruct provided. Note that the answer can only be "yes" or "no".'
)


class LlamaCppRerankerError(RuntimeError):
    pass


def resolve_rerank_model_path(settings: Settings) -> Path:
    path = Path(os.path.expanduser(settings.reranker_model_path)).resolve()
    if not path.is_file():
        raise LlamaCppRerankerError(
            f"Reranker GGUF not found: {path} "
            "(download with userbank-api/scripts/download-rerank-model.sh)"
        )
    return path


def format_rerank_prompt(
    query: str,
    document: str,
    *,
    instruction: str,
) -> str:
    body = (
        f"<Instruct>: {instruction}\n"
        f"<Query>: {query}\n"
        f"<Document>: {document}"
    )
    return (
        f"<|im_start|>system\n{_SYSTEM}<|im_end|>\n"
        f"<|im_start|>user\n{body}<|im_end|>\n"
        "<|im_start|>assistant\n"
        "<think>\n\n</think>\n\n"
    )


def get_rerank_llama(settings: Settings) -> Llama:
    global _model, _model_path

    path = str(resolve_rerank_model_path(settings))
    with _model_lock:
        if _model is not None and _model_path == path:
            return _model

        try:
            from llama_cpp import Llama
            import llama_cpp
        except ImportError as exc:
            raise LlamaCppRerankerError(
                "llama-cpp-python is not installed. "
                'Run: pip install -e ".[embed]" -i https://pypi.tuna.tsinghua.edu.cn/simple'
            ) from exc

        _model = Llama(
            model_path=path,
            embedding=True,
            pooling_type=llama_cpp.LLAMA_POOLING_TYPE_RANK,
            n_ctx=settings.reranker_n_ctx,
            n_batch=settings.reranker_n_ctx,
            n_threads=settings.reranker_n_threads,
            n_gpu_layers=settings.reranker_n_gpu_layers,
            verbose=False,
        )
        _model_path = path
        return _model


def _score_from_embedding(embedding: list[float]) -> float:
    if not embedding:
        raise LlamaCppRerankerError("empty rank embedding")
    # RANK pooling stores the relevance scalar in the first component.
    return float(embedding[0])


def rerank_sync(
    settings: Settings,
    query: str,
    documents: list[str],
) -> list[float]:
    if not documents:
        return []

    instruction = settings.qwen3_rerank_instruction.strip() or (
        "Given a web search query, retrieve relevant passages that answer the query"
    )
    prompts = [
        format_rerank_prompt(query, doc, instruction=instruction) for doc in documents
    ]
    llm = get_rerank_llama(settings)
    with _inference_lock:
        result = llm.create_embedding(prompts)

    items = result.get("data")
    if not isinstance(items, list):
        raise LlamaCppRerankerError("create_embedding response missing data array")

    sorted_items = sorted(items, key=lambda item: item.get("index", 0))
    scores: list[float] = []
    for item in sorted_items:
        embedding = item.get("embedding")
        if not isinstance(embedding, list):
            raise LlamaCppRerankerError("create_embedding response missing embedding")
        scores.append(_score_from_embedding(embedding))

    if len(scores) != len(documents):
        raise LlamaCppRerankerError(
            f"rerank returned {len(scores)} scores for {len(documents)} documents",
        )
    return scores


async def rerank_async(
    settings: Settings,
    query: str,
    documents: list[str],
) -> list[float]:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, rerank_sync, settings, query, documents)


def ping_model(settings: Settings) -> None:
    get_rerank_llama(settings)
