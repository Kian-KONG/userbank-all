import logging
import uuid
from dataclasses import dataclass

from qdrant_client import QdrantClient, models
from qdrant_client.http.exceptions import UnexpectedResponse

from src.core.config import Settings
from src.services.bm25_sparse import text_to_sparse_vector
from src.services.qdrant_url import normalize_qdrant_url

logger = logging.getLogger(__name__)

DENSE_VECTOR_NAME = "dense"
BM25_VECTOR_NAME = "bm25"


@dataclass
class ParagraphPoint:
    chunk_id: str
    document_id: str
    section_id: str
    paragraph_index: int
    section_title: str
    content: str


class QdrantService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._url = normalize_qdrant_url(settings.qdrant_url)
        self.client = QdrantClient(
            url=self._url,
            timeout=settings.qdrant_timeout,
            prefer_grpc=False,
            check_compatibility=False,
        )

    def ping(self) -> None:
        try:
            self.client.get_collections()
        except UnexpectedResponse as exc:
            raise RuntimeError(
                f"Qdrant unreachable at {self._url} (configured: {self._settings.qdrant_url}): {exc}"
            ) from exc

    def _collection_name(self, group_id: str) -> str:
        return f"{self._settings.qdrant_collection_prefix}_{group_id}"

    def _collection_exists(self, name: str) -> bool:
        collections = self.client.get_collections().collections
        return any(c.name == name for c in collections)

    def _is_hybrid_collection(self, name: str) -> bool:
        info = self.client.get_collection(name)
        vectors = info.config.params.vectors
        sparse = info.config.params.sparse_vectors or {}
        has_dense = isinstance(vectors, dict) and DENSE_VECTOR_NAME in vectors
        has_bm25 = BM25_VECTOR_NAME in sparse
        return bool(has_dense and has_bm25)

    def ensure_collection(self, group_id: str) -> None:
        name = self._collection_name(group_id)
        if self._collection_exists(name):
            if self._is_hybrid_collection(name):
                return
            raise RuntimeError(
                f"Qdrant collection {name} exists but is not dense+bm25 hybrid. "
                "Refusing to delete it. Rename/drop the collection manually, then "
                "re-run userbank-api backfill:rag-index."
            )

        self.client.create_collection(
            collection_name=name,
            vectors_config={
                DENSE_VECTOR_NAME: models.VectorParams(
                    size=self._settings.vector_dimension,
                    distance=models.Distance.COSINE,
                ),
            },
            sparse_vectors_config={
                BM25_VECTOR_NAME: models.SparseVectorParams(
                    modifier=models.Modifier.IDF,
                ),
            },
        )

    def _point_id(self, document_id: str, page_number: int, chunk_id: str | None) -> str:
        if chunk_id:
            return str(uuid.uuid5(uuid.NAMESPACE_DNS, chunk_id))
        return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{document_id}:{page_number}"))

    def _named_vectors(self, dense: list[float], text: str) -> dict:
        return {
            DENSE_VECTOR_NAME: dense,
            BM25_VECTOR_NAME: text_to_sparse_vector(text),
        }

    def upsert(
        self,
        group_id: str,
        document_id: str,
        page_number: int,
        text: str,
        vector: list[float],
        metadata: dict | None = None,
        chunk_id: str | None = None,
        filename: str | None = None,
    ) -> str:
        name = self._collection_name(group_id)
        self.ensure_collection(group_id)
        point_id = self._point_id(document_id, page_number, chunk_id)
        resolved_chunk_id = chunk_id or f"{document_id}:{page_number}"
        payload: dict = {
            "chunk_id": resolved_chunk_id,
            "document_id": document_id,
            "page_number": page_number,
            "text": text,
            **(metadata or {}),
        }
        if filename is not None:
            payload["filename"] = filename
        self.client.upsert(
            collection_name=name,
            points=[
                models.PointStruct(
                    id=point_id,
                    vector=self._named_vectors(vector, text),
                    payload=payload,
                )
            ],
        )
        return resolved_chunk_id

    def upsert_paragraph(
        self,
        group_id: str,
        point: ParagraphPoint,
        vector: list[float],
    ) -> str:
        name = self._collection_name(group_id)
        self.ensure_collection(group_id)
        point_id = self._point_id(point.document_id, point.paragraph_index, point.chunk_id)
        payload = {
            "chunk_id": point.chunk_id,
            "document_id": point.document_id,
            "section_id": point.section_id,
            "paragraph_index": point.paragraph_index,
            "section_title": point.section_title,
            "content": point.content,
            "text": point.content,
            "chunk_type": "corpus_paragraph",
        }
        self.client.upsert(
            collection_name=name,
            points=[
                models.PointStruct(
                    id=point_id,
                    vector=self._named_vectors(vector, point.content),
                    payload=payload,
                )
            ],
        )
        return point.chunk_id

    def _payload_to_chunk(self, point) -> dict:
        payload = point.payload or {}
        text = payload.get("text") or payload.get("content", "")
        return {
            "chunk_id": payload.get("chunk_id", str(point.id)),
            "document_id": payload.get("document_id"),
            "page_number": payload.get("page_number"),
            "filename": payload.get("filename"),
            "section_id": payload.get("section_id"),
            "paragraph_index": payload.get("paragraph_index"),
            "section_title": payload.get("section_title"),
            "content": payload.get("content", text),
            "text": text,
            "chunk_type": payload.get("chunk_type"),
        }

    @staticmethod
    def _document_filter(
        document_id: str | None = None,
        document_ids: list[str] | None = None,
    ) -> models.Filter | None:
        if document_ids:
            return models.Filter(
                must=[
                    models.FieldCondition(
                        key="document_id",
                        match=models.MatchAny(any=document_ids),
                    )
                ]
            )
        if document_id:
            return models.Filter(
                must=[
                    models.FieldCondition(
                        key="document_id",
                        match=models.MatchValue(value=document_id),
                    )
                ]
            )
        return None

    def _points_to_results(self, points) -> list[dict]:
        return [
            {
                "chunk_id": p.payload.get("chunk_id", p.id),
                "document_id": p.payload.get("document_id"),
                "page_number": p.payload.get("page_number"),
                "filename": p.payload.get("filename"),
                "section_id": p.payload.get("section_id"),
                "paragraph_index": p.payload.get("paragraph_index"),
                "section_title": p.payload.get("section_title"),
                "text": p.payload.get("text") or p.payload.get("content", ""),
                "score": p.score,
                "metadata": {
                    k: v
                    for k, v in (p.payload or {}).items()
                    if k
                    not in (
                        "chunk_id",
                        "document_id",
                        "page_number",
                        "filename",
                        "section_id",
                        "paragraph_index",
                        "section_title",
                        "text",
                        "content",
                    )
                },
            }
            for p in points
        ]

    def scroll_chunks(
        self,
        group_id: str,
        document_id: str | None = None,
    ) -> list[dict]:
        name = self._collection_name(group_id)
        if not self._collection_exists(name):
            return []

        filter_ = None
        if document_id:
            filter_ = models.Filter(
                must=[
                    models.FieldCondition(
                        key="document_id",
                        match=models.MatchValue(value=document_id),
                    )
                ]
            )

        chunks: list[dict] = []
        offset = None
        while True:
            points, offset = self.client.scroll(
                collection_name=name,
                scroll_filter=filter_,
                limit=100,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            for point in points:
                chunks.append(self._payload_to_chunk(point))
            if offset is None:
                break
        return chunks

    def scroll_section(
        self,
        group_id: str,
        document_id: str,
        section_id: str,
    ) -> list[dict]:
        name = self._collection_name(group_id)
        if not self._collection_exists(name):
            return []

        filter_ = models.Filter(
            must=[
                models.FieldCondition(
                    key="document_id",
                    match=models.MatchValue(value=document_id),
                ),
                models.FieldCondition(
                    key="section_id",
                    match=models.MatchValue(value=section_id),
                ),
            ]
        )

        chunks: list[dict] = []
        offset = None
        while True:
            points, offset = self.client.scroll(
                collection_name=name,
                scroll_filter=filter_,
                limit=100,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            for point in points:
                chunks.append(self._payload_to_chunk(point))
            if offset is None:
                break

        chunks.sort(
            key=lambda c: c.get("paragraph_index") if c.get("paragraph_index") is not None else 0
        )
        return chunks

    def search(
        self,
        group_id: str,
        vector: list[float],
        top_k: int | None = None,
        document_id: str | None = None,
        document_ids: list[str] | None = None,
    ) -> list[dict]:
        name = self._collection_name(group_id)
        if not self._collection_exists(name):
            return []
        if not self._is_hybrid_collection(name):
            logger.warning(
                "Collection %s is not dense+bm25; recreate via ensure_collection/backfill",
                name,
            )
            return []

        filter_ = self._document_filter(document_id, document_ids)
        result = self.client.query_points(
            collection_name=name,
            query=vector,
            using=DENSE_VECTOR_NAME,
            limit=top_k or self._settings.search_top_k,
            query_filter=filter_,
        )
        return self._points_to_results(result.points)

    def hybrid_search(
        self,
        group_id: str,
        dense_vector: list[float],
        query_text: str,
        top_k: int | None = None,
        document_id: str | None = None,
        document_ids: list[str] | None = None,
    ) -> list[dict]:
        """Dense + BM25 sparse search with RRF fusion inside Qdrant."""
        name = self._collection_name(group_id)
        if not self._collection_exists(name):
            return []
        if not self._is_hybrid_collection(name):
            logger.warning(
                "Collection %s is not dense+bm25; recreate via ensure_collection/backfill",
                name,
            )
            return []

        limit = top_k or self._settings.search_top_k
        filter_ = self._document_filter(document_id, document_ids)
        sparse = text_to_sparse_vector(query_text)
        if not sparse.indices:
            return self.search(
                group_id=group_id,
                vector=dense_vector,
                top_k=limit,
                document_id=document_id,
                document_ids=document_ids,
            )

        result = self.client.query_points(
            collection_name=name,
            prefetch=[
                models.Prefetch(
                    query=dense_vector,
                    using=DENSE_VECTOR_NAME,
                    limit=limit,
                    filter=filter_,
                ),
                models.Prefetch(
                    query=sparse,
                    using=BM25_VECTOR_NAME,
                    limit=limit,
                    filter=filter_,
                ),
            ],
            query=models.FusionQuery(fusion=models.Fusion.RRF),
            limit=limit,
        )
        return self._points_to_results(result.points)

    def delete_document(self, group_id: str, document_id: str) -> int:
        name = self._collection_name(group_id)
        if not self._collection_exists(name):
            return 0
        result = self.client.delete(
            collection_name=name,
            points_selector=models.FilterSelector(
                filter=models.Filter(
                    must=[
                        models.FieldCondition(
                            key="document_id",
                            match=models.MatchValue(value=document_id),
                        )
                    ]
                )
            ),
        )
        return 1 if result.status in ("completed", "acknowledged") else 0
