from unittest.mock import MagicMock

from src.services.bm25 import Bm25Service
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


def test_bm25_chinese_query_matches_document():
    svc = Bm25Service(MagicMock(), MagicMock())
    svc.upsert("g1", "chunk-cn", "用户银行是一家提供金融服务的机构")
    svc.upsert("g1", "chunk-a", "今天天气很好阳光明媚")
    svc.upsert("g1", "chunk-b", "机器学习模型训练需要大量数据")

    results = svc.search("g1", "用户银行")

    assert results
    assert results[0]["chunk_id"] == "chunk-cn"
    assert results[0]["score"] > 0


def test_bm25_english_query_still_works():
    svc = Bm25Service(MagicMock(), MagicMock())
    svc.upsert("g2", "chunk-en", "The quick brown fox jumps over the lazy dog")
    svc.upsert("g2", "chunk-a", "Something else entirely")
    svc.upsert("g2", "chunk-b", "Another unrelated paragraph here")

    results = svc.search("g2", "quick fox")

    assert results
    assert results[0]["chunk_id"] == "chunk-en"
    assert results[0]["score"] > 0
