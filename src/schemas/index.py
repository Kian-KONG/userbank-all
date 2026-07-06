from pydantic import BaseModel


class IndexDocumentResponse(BaseModel):
    document_id: str
    page_count: int
    chunk_count: int


class DeleteResponse(BaseModel):
    deleted_count: int
