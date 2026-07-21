"""Qwen3 embeddings via OpenVINO (Optimum Intel) — experimental, not the recommended production path.

Prefer llama_cpp + official Q8_0 GGUF. See README.md.
"""

from __future__ import annotations

import asyncio
import os
import threading
from pathlib import Path
from typing import TYPE_CHECKING, Any

from src.core.config import Settings

if TYPE_CHECKING:
    from optimum.intel import OVModelForFeatureExtraction
    from transformers import PreTrainedTokenizerBase

_model: OVModelForFeatureExtraction | None = None
_tokenizer: PreTrainedTokenizerBase | None = None
_model_key: str | None = None
_model_lock = threading.Lock()
_inference_lock = threading.Lock()


class OpenVINOEmbedderError(RuntimeError):
    pass


def _resolve_model_ref(settings: Settings) -> str:
    raw = settings.embed_openvino_model.strip()
    if not raw:
        raise OpenVINOEmbedderError("EMBED_OPENVINO_MODEL is empty")

    expanded = os.path.expanduser(raw)
    path = Path(expanded)
    if path.is_dir():
        return str(path.resolve())
    return raw


def last_token_pool(last_hidden_states: Any, attention_mask: Any) -> Any:
    import torch

    left_padding = attention_mask[:, -1].sum() == attention_mask.shape[0]
    if left_padding:
        return last_hidden_states[:, -1]
    sequence_lengths = attention_mask.sum(dim=1) - 1
    batch_size = last_hidden_states.shape[0]
    return last_hidden_states[
        torch.arange(batch_size, device=last_hidden_states.device),
        sequence_lengths,
    ]


def get_openvino_model(settings: Settings) -> tuple[OVModelForFeatureExtraction, PreTrainedTokenizerBase]:
    global _model, _tokenizer, _model_key

    model_ref = _resolve_model_ref(settings)
    device = settings.embed_openvino_device
    cache_key = f"{model_ref}::{device}"

    with _model_lock:
        if _model is not None and _tokenizer is not None and _model_key == cache_key:
            return _model, _tokenizer

        try:
            from optimum.intel import OVModelForFeatureExtraction
            from transformers import AutoTokenizer
        except ImportError as exc:
            raise OpenVINOEmbedderError(
                "OpenVINO backend requires optimum-intel. "
                'Run: pip install -e ".[embed-openvino]"'
            ) from exc

        tokenizer = AutoTokenizer.from_pretrained(model_ref, padding_side="left")
        model = OVModelForFeatureExtraction.from_pretrained(
            model_ref,
            export=False,
            device=device,
        )

        _model = model
        _tokenizer = tokenizer
        _model_key = cache_key
        return _model, _tokenizer


def embed_texts_sync(settings: Settings, texts: list[str]) -> list[list[float]]:
    if not texts:
        return []

    model, tokenizer = get_openvino_model(settings)

    with _inference_lock:
        import torch

        batch_dict = tokenizer(
            texts,
            padding=True,
            truncation=True,
            max_length=settings.embed_n_ctx,
            return_tensors="pt",
        )
        batch_dict = {key: value.to(model.device) for key, value in batch_dict.items()}
        outputs = model(**batch_dict)
        pooled = last_token_pool(outputs.last_hidden_state, batch_dict["attention_mask"])
        return pooled.detach().cpu().tolist()


async def embed_texts_async(settings: Settings, texts: list[str]) -> list[list[float]]:
    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, embed_texts_sync, settings, texts)


def ping_model(settings: Settings) -> None:
    get_openvino_model(settings)
