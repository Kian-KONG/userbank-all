import math

from src.services.qwen3_embedding import (
    EOS_TOKEN,
    l2_normalize,
    prepare_text,
    truncate_dim,
)


def test_prepare_text_document_appends_eos():
    assert prepare_text("hello", input_type="document") == f"hello{EOS_TOKEN}"


def test_prepare_text_query_uses_instruction():
    prepared = prepare_text("hello", input_type="query")
    assert prepared.startswith("Instruct: Given a web search query")
    assert "Query: hello" in prepared
    assert prepared.endswith(EOS_TOKEN)


def test_l2_normalize_unit_length():
    normalized = l2_normalize([3.0, 4.0])
    assert math.isclose(math.sqrt(sum(value * value for value in normalized)), 1.0)


def test_truncate_dim_keeps_prefix():
    assert truncate_dim([1.0, 2.0, 3.0], 2) == [1.0, 2.0]
