from pathlib import Path
from unittest.mock import Mock

import pytest

from src.services.llama_cpp_embedder import (
    CANONICAL_EMBED_GGUF,
    LlamaCppEmbedderError,
    resolve_model_path,
)


def test_resolve_model_path_rejects_non_q8(tmp_path: Path) -> None:
    bad = tmp_path / "Qwen3-Embedding-0.6B-BF16.gguf"
    bad.write_bytes(b"x")
    with pytest.raises(LlamaCppEmbedderError, match="Q8_0"):
        resolve_model_path(Mock(embed_model_path=str(bad)))


def test_resolve_model_path_accepts_canonical_q8(tmp_path: Path) -> None:
    good = tmp_path / CANONICAL_EMBED_GGUF
    good.write_bytes(b"x")
    path = resolve_model_path(Mock(embed_model_path=str(good)))
    assert path.name == CANONICAL_EMBED_GGUF
