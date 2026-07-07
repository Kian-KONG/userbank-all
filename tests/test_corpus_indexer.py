from unittest.mock import AsyncMock, Mock

import pytest

from src.services.corpus_indexer import flatten_corpus, CorpusIndexerService


SAMPLE_CORPUS = {
    "nodes": [
        {
            "id": "1",
            "title": "前言",
            "paragraphs": ["Intro paragraph.", ""],
            "children": [],
        },
        {
            "id": "2",
            "title": "第一章",
            "paragraphs": [
                "First section paragraph.",
                {"type": "image", "content": "chart label", "image_path": "/tmp/x.png"},
                "Third paragraph.",
            ],
            "children": ["3"],
        },
        {
            "id": "3",
            "title": "1.1 小节",
            "paragraphs": [{"type": "image", "content": "", "image_path": "/tmp/y.png"}],
            "children": [],
        },
    ],
}


def test_flatten_corpus_skips_empty_and_image_without_text():
    doc_id = "doc-123"
    points = flatten_corpus(SAMPLE_CORPUS, doc_id)

    assert len(points) == 4
    assert points[0].chunk_id == f"{doc_id}:1:0"
    assert points[0].section_title == "前言"
    assert points[0].content == "Intro paragraph."

    assert points[1].chunk_id == f"{doc_id}:2:0"
    assert points[2].chunk_id == f"{doc_id}:2:1"
    assert points[2].content == "chart label"
    assert points[3].chunk_id == f"{doc_id}:2:2"


@pytest.mark.asyncio
async def test_index_corpus_mock_embed():
    settings = Mock()
    embedding = AsyncMock()
    embedding.embed.return_value = [[0.1, 0.2], [0.3, 0.4], [0.5, 0.6], [0.7, 0.8]]

    qdrant = Mock()
    bm25 = Mock()

    indexer = CorpusIndexerService(settings, embedding, qdrant, bm25)
    result = await indexer.index_corpus(SAMPLE_CORPUS, "doc-123", "group-a")

    assert result["chunk_count"] == 4
    assert result["node_count"] == 3
    assert qdrant.upsert_paragraph.call_count == 4
    assert bm25.upsert.call_count == 4


def test_read_section_slices_paragraphs():
    qdrant = Mock()
    qdrant.scroll_section.return_value = [
        {"paragraph_index": 0, "content": "A", "text": "A"},
        {"paragraph_index": 1, "content": "B", "text": "B"},
        {"paragraph_index": 2, "content": "C", "text": "C"},
    ]

    indexer = CorpusIndexerService(Mock(), Mock(), qdrant, Mock())
    result = indexer.read_section("group-a", "doc-1", "2", start_paragraph=1, end_paragraph=2)

    assert result["ok"] is True
    assert len(result["paragraphs"]) == 1
    assert result["paragraphs"][0]["text"] == "B"
    assert result["ref"]["paragraph_indexes"] == [1]


def test_read_section_not_found():
    qdrant = Mock()
    qdrant.scroll_section.return_value = []

    indexer = CorpusIndexerService(Mock(), Mock(), qdrant, Mock())
    result = indexer.read_section("group-a", "doc-1", "99")

    assert result["ok"] is False
    assert "not found" in result["error"]
