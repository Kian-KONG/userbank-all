from pydantic import BaseModel


class SearchRequest(BaseModel):
    query: str
    collection: str
    filters: dict | None = None
    top_k: int | None = None
    rerank_enabled: bool | None = None
    hybrid_enabled: bool | None = True


class SearchHit(BaseModel):
    chunk_id: str
    document_id: str | None = None
    page_number: int | None = None
    section_id: str | None = None
    paragraph_index: int | None = None
    section_title: str | None = None
    text: str = ""
    score: float = 0.0
    metadata: dict = {}


class SearchResponse(BaseModel):
    results: list[SearchHit]
