from pydantic import BaseModel


class IndexDocumentResponse(BaseModel):
    document_id: str
    page_count: int
    chunk_count: int


class IndexChunkRequest(BaseModel):
    document_id: str
    group_id: str
    page_number: int
    text: str
    chunk_id: str | None = None
    vector: list[float] | None = None
    filename: str | None = None
    metadata: dict | None = None


class IndexChunkResponse(BaseModel):
    chunk_id: str
    page_number: int


class BatchChunkItem(BaseModel):
    chunk_id: str
    page_number: int
    text: str
    vector: list[float] | None = None
    metadata: dict | None = None


class BatchIndexRequest(BaseModel):
    group_id: str
    document_id: str
    filename: str | None = None
    chunks: list[BatchChunkItem]


class BatchIndexResponse(BaseModel):
    indexed: int
    chunk_ids: list[str]


class DeleteResponse(BaseModel):
    deleted_count: int
