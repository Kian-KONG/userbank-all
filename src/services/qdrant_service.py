import uuid

from qdrant_client import QdrantClient, models

from src.config import settings


class QdrantService:
    def __init__(self) -> None:
        self.client = QdrantClient(settings.qdrant_url)

    def _collection_name(self, group_id: str) -> str:
        return f"{settings.qdrant_collection_prefix}_{group_id}"

    def ensure_collection(self, group_id: str) -> None:
        name = self._collection_name(group_id)
        collections = self.client.get_collections().collections
        if not any(c.name == name for c in collections):
            self.client.create_collection(
                collection_name=name,
                vectors_config=models.VectorParams(
                    size=settings.vector_dimension,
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
    ) -> str:
        name = self._collection_name(group_id)
        self.ensure_collection(group_id)
        point_id = str(
            uuid.uuid5(uuid.NAMESPACE_DNS, f"{document_id}:{page_number}")
        )
        self.client.upsert(
            collection_name=name,
            points=[
                models.PointStruct(
                    id=point_id,
                    vector=vector,
                    payload={
                        "chunk_id": point_id,
                        "document_id": document_id,
                        "page_number": page_number,
                        "text": text,
                        **(metadata or {}),
                    },
                )
            ],
        )
        return point_id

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
        hits = self.client.search(
            collection_name=name,
            query_vector=vector,
            limit=top_k or settings.search_top_k,
            query_filter=filter_,
        )
        return [
            {
                "chunk_id": h.payload.get("chunk_id", h.id),
                "document_id": h.payload.get("document_id"),
                "page_number": h.payload.get("page_number"),
                "text": h.payload.get("text", ""),
                "score": h.score,
                "metadata": {
                    k: v
                    for k, v in h.payload.items()
                    if k
                    not in (
                        "chunk_id",
                        "document_id",
                        "page_number",
                        "text",
                    )
                },
            }
            for h in hits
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
        return result.status.count if hasattr(result, "status") else 0


qdrant = QdrantService()
