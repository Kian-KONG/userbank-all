from pydantic import BaseModel


class RerankRequest(BaseModel):
    query: str
    documents: list[dict]
    model: str | None = None


class RerankResult(BaseModel):
    index: int
    relevance_score: float


class RerankResponse(BaseModel):
    results: list[RerankResult]
