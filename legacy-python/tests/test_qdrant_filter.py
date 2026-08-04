from src.services.qdrant import QdrantService


def test_document_filter_single():
    filt = QdrantService._document_filter(document_id="doc-1")
    assert filt is not None
    assert filt.must[0].key == "document_id"


def test_document_filter_multi():
    filt = QdrantService._document_filter(document_ids=["doc-1", "doc-2"])
    assert filt is not None
    assert filt.must[0].key == "document_id"


def test_document_filter_none():
    assert QdrantService._document_filter() is None
