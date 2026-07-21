from src.services.bm25_sparse import text_to_sparse_vector, token_to_index
from src.services.bm25_tokenizer import tokenize


def test_tokenize_chinese_chars_individually():
    assert tokenize("用户银行") == ["用", "户", "银", "行"]


def test_tokenize_english_whitespace_words():
    assert tokenize("hello world") == ["hello", "world"]


def test_tokenize_mixed_chinese_english():
    assert tokenize("用户银行 UserBank 2024") == [
        "用",
        "户",
        "银",
        "行",
        "UserBank",
        "2024",
    ]


def test_token_to_index_stable():
    assert token_to_index("银行") == token_to_index("银行")
    assert token_to_index("银行") != token_to_index("用户")


def test_text_to_sparse_vector_has_sorted_indices():
    sparse = text_to_sparse_vector("用户银行 UserBank 用户")
    assert sparse.indices
    assert sparse.indices == sorted(sparse.indices)
    assert len(sparse.indices) == len(sparse.values)
    # "用户" appears twice → TF for those tokens accumulates
    assert all(v >= 1.0 for v in sparse.values)


def test_text_to_sparse_vector_empty():
    sparse = text_to_sparse_vector("   ")
    assert sparse.indices == []
    assert sparse.values == []
