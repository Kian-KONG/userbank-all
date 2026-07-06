import uuid

from qdrant_client import QdrantClient, models

from src.core.config import Settings


class QdrantService:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self.client = QdrantClient(
            url=settings.qdrant_url,
            timeout=settings.qdrant_timeout,
        )

    def _collection_name(self, group_id: str) -> str:
        return f"{self._settings.qdrant_collection_prefix}_{group_id}"

    def ensure_collection(self, group_id: str) -> None:
        name = self._collection_name(group_id)
        collections = self.client.get_collections().collections
        if not any(c.name == name for c in collections):
            self.client.create_collection(
                collection_name=name,
                vectors_config=models.VectorParams(
                    size=self._settings.vector_dimension,
                    distance=models.Distance.COSINE,
                ),
            )

    def upsert(
        self,
        group_id: str,
        document_id: str,
        page_number: int,
        text: str,
        vector: list[float],
        metadata: dict | None = None,
        chunk_id: str | None = None,
    ) -> str:
        name = self._collection_name(group_id)
        self.ensure_collection(group_id)
        point_id = str(
            uuid.uuid5(uuid.NAMESPACE_DNS, f"{document_id}:{page_number}")
        )
        resolved_chunk_id = chunk_id or point_id
        self.client.upsert(
            collection_name=name,
            points=[
                models.PointStruct(
                    id=point_id,
                    vector=vector,
                    payload={
                        "chunk_id": resolved_chunk_id,
                        "document_id": document_id,
                        "page_number": page_number,
                        "text": text,
                        **(metadata or {}),
                    },
                )
            ],
        )
        return resolved_chunk_id

    def scroll_chunks(
        self,
        group_id: str,
        document_id: str | None = None,
    ) -> list[dict]:
        name = self._collection_name(group_id)
        collections = self.client.get_collections().collections
        if not any(c.name == name for c in collections):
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
                payload = point.payload or {}
                chunks.append(
                    {
                        "chunk_id": payload.get("chunk_id", str(point.id)),
                        "document_id": payload.get("document_id"),
                        "page_number": payload.get("page_number"),
                        "text": payload.get("text", ""),
                    }
                )
            if offset is None:
                break
        return chunks

    def search(
        self,
        group_id: str,
        vector: list[float],
        top_k: int | None = None,
        document_id: str | None = None,
    ) -> list[dict]:
        name = self._collection_name(group_id)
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
        result = self.client.query_points(
            collection_name=name,
            query=vector,
            limit=top_k or self._settings.search_top_k,
            query_filter=filter_,
        )
        return [
            {
                "chunk_id": p.payload.get("chunk_id", p.id),
                "document_id": p.payload.get("document_id"),
                "page_number": p.payload.get("page_number"),
                "text": p.payload.get("text", ""),
                "score": p.score,
                "metadata": {
                    k: v
                    for k, v in p.payload.items()
                    if k
                    not in (
                        "chunk_id",
                        "document_id",
                        "page_number",
                        "text",
                    )
                },
            }
            for p in result.points
        ]

    def delete_document(self, group_id: str, document_id: str) -> int:
        name = self._collection_name(group_id)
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
