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


class IndexChunkResponse(BaseModel):
    chunk_id: str
    page_number: int


class DeleteResponse(BaseModel):
    deleted_count: int
