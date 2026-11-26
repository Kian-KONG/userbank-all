from pydantic import BaseModel, Field


class RerankRequest(BaseModel):
    query: str
    documents: list[str | dict]
    model: str | None = None
    top_n: int | None = Field(default=None, ge=1)


class RerankResult(BaseModel):
    index: int
    relevance_score: float


class RerankResponse(BaseModel):
    results: list[RerankResult]
