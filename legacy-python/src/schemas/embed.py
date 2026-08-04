from typing import Literal

from pydantic import BaseModel


class EmbedRequest(BaseModel):
    texts: list[str]
    model: str | None = None
    input_type: Literal["query", "document"] = "document"


class EmbedResponse(BaseModel):
    embeddings: list[list[float]]
    dimension: int
    model: str | None = None
