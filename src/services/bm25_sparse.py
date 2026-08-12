"""Encode text as Qdrant sparse vectors for BM25-style retrieval.

Qdrant stores term frequencies; with SparseVectorParams(modifier=IDF) it
applies IDF at query time (BM25-like scoring inside Qdrant).
"""

from __future__ import annotations

import hashlib
from collections import Counter

from qdrant_client import models

from src.services.bm25_tokenizer import tokenize

# Qdrant sparse indices must be non-negative uint32-compatible ints.
_INDEX_MOD = 2_147_483_647


def token_to_index(token: str) -> int:
    digest = hashlib.md5(token.encode("utf-8")).digest()
    return int.from_bytes(digest[:4], "big") % _INDEX_MOD


def text_to_sparse_vector(text: str) -> models.SparseVector:
    """Build a TF sparse vector from mixed CJK/Latin text."""
    tokens = tokenize(text)
    if not tokens:
        return models.SparseVector(indices=[], values=[])

    counts = Counter(tokens)
    # Collapse rare hash collisions by summing TFs.
    index_tf: dict[int, float] = {}
    for token, tf in counts.items():
        idx = token_to_index(token)
        index_tf[idx] = index_tf.get(idx, 0.0) + float(tf)

    paired = sorted(index_tf.items(), key=lambda item: item[0])
    return models.SparseVector(
        indices=[idx for idx, _ in paired],
        values=[val for _, val in paired],
    )
