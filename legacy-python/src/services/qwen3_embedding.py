"""Qwen3-Embedding text prep and vector post-processing for llama.cpp."""

from __future__ import annotations

import math
from typing import Literal

EOS_TOKEN = "<|endoftext|>"
DEFAULT_QUERY_INSTRUCTION = (
    "Given a web search query, retrieve relevant passages that answer the query"
)

InputType = Literal["query", "document"]


def prepare_text(
    text: str,
    input_type: InputType = "document",
    instruction: str = DEFAULT_QUERY_INSTRUCTION,
) -> str:
    if input_type == "query":
        body = f"Instruct: {instruction}\nQuery: {text}"
    else:
        body = text
    if not body.endswith(EOS_TOKEN):
        body = f"{body}{EOS_TOKEN}"
    return body


def l2_normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(value * value for value in vector))
    if norm == 0:
        return vector
    return [value / norm for value in vector]


def truncate_dim(vector: list[float], dimension: int) -> list[float]:
    if len(vector) < dimension:
        raise ValueError(
            f"Embedding dimension {len(vector)} is smaller than expected {dimension}",
        )
    return vector[:dimension]
