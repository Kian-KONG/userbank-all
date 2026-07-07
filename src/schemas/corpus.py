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


class IndexCorpusRequest(BaseModel):
    corpus: dict
    document_id: str
    group_id: str


class IndexedChunkInfo(BaseModel):
    chunk_id: str
    section_id: str
    paragraph_index: int
    section_title: str
    content: str


class IndexCorpusResponse(BaseModel):
    document_id: str
    chunk_count: int
    node_count: int
    chunks: list[IndexedChunkInfo] = []


class ReadSectionRequest(BaseModel):
    group_id: str
    doc_id: str
    section_id: str
    start_paragraph: int = 0
    end_paragraph: int = -1


class ReadSectionParagraph(BaseModel):
    paragraph_index: int
    type: str = "text"
    text: str = ""


class ReadSectionRef(BaseModel):
    doc_id: str
    node_id: str
    paragraph_indexes: list[int] = []


class ReadSectionResponse(BaseModel):
    ok: bool
    error: str | None = None
    ref: ReadSectionRef
    paragraphs: list[ReadSectionParagraph] = []
