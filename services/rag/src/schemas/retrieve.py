from pydantic import BaseModel, model_validator


class RetrieveFilters(BaseModel):
    document_id: str | None = None
    document_ids: list[str] | None = None


class RetrieveRequest(BaseModel):
    query: str
    group_id: str
    filters: RetrieveFilters | None = None
    top_k: int | None = None
    rerank_enabled: bool | None = None
    hybrid_enabled: bool | None = True

    @model_validator(mode="after")
    def validate_filters(self) -> "RetrieveRequest":
        if self.filters:
            if self.filters.document_id and self.filters.document_ids:
                raise ValueError("Use document_id or document_ids, not both")
        return self


class Citation(BaseModel):
    chunk_id: str
    document_id: str | None = None
    page_number: int | None = None
    filename: str | None = None
    text: str
    score: float = 0.0
    dense_score: float | None = None
    score_kind: str = "rrf"
    reranked: bool = False
    metadata: dict | None = None


class RetrieveResponse(BaseModel):
    chunks: list[str]
    citations: list[Citation]
    evidence: str = "abstain"
    reranked: bool = False
