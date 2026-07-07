from dataclasses import dataclass

from src.core.config import Settings
from src.services.bm25 import Bm25Service
from src.services.embed_text import EMBED_MAX_BATCH_SIZE
from src.services.embedding import EmbeddingService
from src.services.qdrant import ParagraphPoint, QdrantService

EMBED_BATCH_SIZE = EMBED_MAX_BATCH_SIZE


@dataclass
class IndexedParagraph:
    chunk_id: str
    section_id: str
    paragraph_index: int
    section_title: str
    content: str


def _paragraph_text(paragraph: str | dict) -> str:
    if isinstance(paragraph, str):
        return paragraph.strip()
    if isinstance(paragraph, dict):
        return (paragraph.get("content") or "").strip()
    return ""


def flatten_corpus(corpus: dict, document_id: str) -> list[ParagraphPoint]:
    points: list[ParagraphPoint] = []
    skipped_images = 0

    for node in corpus.get("nodes", []):
        section_id = str(node.get("id", ""))
        section_title = str(node.get("title", ""))
        for p_idx, paragraph in enumerate(node.get("paragraphs", [])):
            if isinstance(paragraph, dict) and paragraph.get("type") == "image":
                text = _paragraph_text(paragraph)
                if not text:
                    skipped_images += 1
                    continue
            else:
                text = _paragraph_text(paragraph)

            if not text:
                continue

            chunk_id = f"{document_id}:{section_id}:{p_idx}"
            points.append(
                ParagraphPoint(
                    chunk_id=chunk_id,
                    document_id=document_id,
                    section_id=section_id,
                    paragraph_index=p_idx,
                    section_title=section_title,
                    content=text,
                )
            )

    return points


class CorpusIndexerService:
    def __init__(
        self,
        settings: Settings,
        embedding: EmbeddingService,
        qdrant: QdrantService,
        bm25: Bm25Service,
    ) -> None:
        self._settings = settings
        self._embedding = embedding
        self._qdrant = qdrant
        self._bm25 = bm25

    async def index_corpus(
        self,
        corpus: dict,
        document_id: str,
        group_id: str,
    ) -> dict:
        points = flatten_corpus(corpus, document_id)
        if not points:
            return {"chunk_count": 0, "skipped_images": 0, "chunks": []}

        indexed: list[IndexedParagraph] = []
        for batch_start in range(0, len(points), EMBED_BATCH_SIZE):
            batch = points[batch_start : batch_start + EMBED_BATCH_SIZE]
            texts = [p.content for p in batch]
            vectors = await self._embedding.embed(texts)
            if len(vectors) != len(batch):
                raise RuntimeError("Embedding batch size mismatch")

            for point, vector in zip(batch, vectors):
                self._qdrant.upsert_paragraph(group_id, point, vector)
                self._bm25.upsert(
                    group_id=group_id,
                    chunk_id=point.chunk_id,
                    text=point.content,
                    document_id=document_id,
                    section_id=point.section_id,
                    paragraph_index=point.paragraph_index,
                    section_title=point.section_title,
                )
                indexed.append(
                    IndexedParagraph(
                        chunk_id=point.chunk_id,
                        section_id=point.section_id,
                        paragraph_index=point.paragraph_index,
                        section_title=point.section_title,
                        content=point.content,
                    )
                )

        node_count = len(corpus.get("nodes", []))
        return {
            "document_id": document_id,
            "chunk_count": len(indexed),
            "node_count": node_count,
            "chunks": [
                {
                    "chunk_id": c.chunk_id,
                    "section_id": c.section_id,
                    "paragraph_index": c.paragraph_index,
                    "section_title": c.section_title,
                    "content": c.content,
                }
                for c in indexed
            ],
        }

    def read_section(
        self,
        group_id: str,
        doc_id: str,
        section_id: str,
        start_paragraph: int = 0,
        end_paragraph: int = -1,
    ) -> dict:
        rows = self._qdrant.scroll_section(group_id, doc_id, section_id)
        if not rows:
            return {
                "ok": False,
                "error": f"section_id '{section_id}' not found in doc '{doc_id}'",
                "ref": {
                    "doc_id": doc_id,
                    "node_id": section_id,
                    "paragraph_indexes": [],
                },
                "paragraphs": [],
            }

        n = len(rows)
        start = max(0, min(start_paragraph, n))
        end = n if end_paragraph == -1 else max(start, min(end_paragraph, n))
        sliced = rows[start:end]

        paragraphs = [
            {
                "paragraph_index": row.get("paragraph_index", 0),
                "type": "text",
                "text": row.get("content") or row.get("text", ""),
            }
            for row in sliced
            if (row.get("content") or row.get("text", "")).strip()
        ]
        paragraph_indexes = sorted({p["paragraph_index"] for p in paragraphs})

        return {
            "ok": True,
            "ref": {
                "doc_id": doc_id,
                "node_id": section_id,
                "paragraph_indexes": paragraph_indexes,
            },
            "paragraphs": paragraphs,
        }
