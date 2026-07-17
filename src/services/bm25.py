from dataclasses import dataclass, field

from rank_bm25 import BM25Okapi

from src.core.config import Settings
from src.services.bm25_tokenizer import tokenize
from src.services.qdrant import QdrantService


@dataclass
class _GroupIndex:
    entries: dict[str, dict] = field(default_factory=dict)
    ordered_chunk_ids: list[str] = field(default_factory=list)
    bm25: BM25Okapi | None = None
    loaded: bool = False


class Bm25Service:
    def __init__(self, settings: Settings, qdrant: QdrantService) -> None:
        self._settings = settings
        self._qdrant = qdrant
        self._indexes: dict[str, _GroupIndex] = {}

    def _get_index(self, group_id: str) -> _GroupIndex:
        if group_id not in self._indexes:
            self._indexes[group_id] = _GroupIndex()
        return self._indexes[group_id]

    def _rebuild(self, index: _GroupIndex) -> None:
        index.ordered_chunk_ids = list(index.entries.keys())
        texts = [index.entries[cid]["text"] for cid in index.ordered_chunk_ids]
        if texts:
            tokenized = [tokenize(text) for text in texts]
            index.bm25 = BM25Okapi(tokenized)
        else:
            index.bm25 = None

    def _load_from_qdrant(self, group_id: str) -> None:
        index = self._get_index(group_id)
        if index.loaded:
            return
        chunks = self._qdrant.scroll_chunks(group_id)
        for chunk in chunks:
            chunk_id = chunk["chunk_id"]
            text = chunk.get("text") or chunk.get("content", "")
            if not chunk_id or not text:
                continue
            index.entries[chunk_id] = {
                "text": text,
                "document_id": chunk.get("document_id"),
                "page_number": chunk.get("page_number"),
                "filename": chunk.get("filename"),
                "section_id": chunk.get("section_id"),
                "paragraph_index": chunk.get("paragraph_index"),
                "section_title": chunk.get("section_title"),
            }
        self._rebuild(index)
        index.loaded = True

    def upsert(
        self,
        group_id: str,
        chunk_id: str,
        text: str,
        document_id: str | None = None,
        page_number: int | None = None,
        filename: str | None = None,
        section_id: str | None = None,
        paragraph_index: int | None = None,
        section_title: str | None = None,
    ) -> None:
        index = self._get_index(group_id)
        index.entries[chunk_id] = {
            "text": text,
            "document_id": document_id,
            "page_number": page_number,
            "filename": filename,
            "section_id": section_id,
            "paragraph_index": paragraph_index,
            "section_title": section_title,
        }
        self._rebuild(index)
        index.loaded = True

    def delete_document(self, group_id: str, document_id: str) -> int:
        index = self._get_index(group_id)
        if not index.loaded and not index.entries:
            self._load_from_qdrant(group_id)

        to_remove = [
            cid
            for cid, entry in index.entries.items()
            if entry.get("document_id") == document_id
            or cid.startswith(f"{document_id}:")
        ]
        for cid in to_remove:
            del index.entries[cid]
        self._rebuild(index)
        return len(to_remove)

    def search(
        self,
        group_id: str,
        query: str,
        top_k: int = 20,
        document_ids: list[str] | None = None,
    ) -> list[dict]:
        if not query.strip():
            return []

        index = self._get_index(group_id)
        if not index.loaded and not index.entries:
            self._load_from_qdrant(group_id)

        if not index.bm25 or not index.ordered_chunk_ids:
            return []

        tokenized_query = tokenize(query)
        scores = index.bm25.get_scores(tokenized_query)
        ranked_indices = sorted(
            range(len(scores)),
            key=lambda i: scores[i],
            reverse=True,
        )

        results: list[dict] = []
        for idx in ranked_indices:
            score = float(scores[idx])
            if score <= 0:
                continue
            chunk_id = index.ordered_chunk_ids[idx]
            entry = index.entries[chunk_id]
            if document_ids and entry.get("document_id") not in document_ids:
                continue
            results.append(
                {
                    "chunk_id": chunk_id,
                    "document_id": entry.get("document_id"),
                    "page_number": entry.get("page_number"),
                    "filename": entry.get("filename"),
                    "section_id": entry.get("section_id"),
                    "paragraph_index": entry.get("paragraph_index"),
                    "section_title": entry.get("section_title"),
                    "text": entry["text"],
                    "score": score,
                }
            )
            if len(results) >= top_k:
                break
        return results
