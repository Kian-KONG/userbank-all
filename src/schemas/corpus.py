from pydantic import BaseModel


class GenerateRequest(BaseModel):
    markdown: str
    name: str = "doc"


class AskRequest(BaseModel):
    corpus: dict
    question: str
    retrieval: str = "bm25"
    neighbor_window: str = "1,-1"
    max_rounds: int = 12


class AskResponse(BaseModel):
    answer: str
