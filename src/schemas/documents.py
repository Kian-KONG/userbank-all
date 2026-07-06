from pydantic import BaseModel


class MineruPage(BaseModel):
    page_number: int
    text: str
    image_base64: str | None = None


class ParseResponse(BaseModel):
    pages: list[MineruPage]
    markdown: str
    page_count: int
    middle_json: dict | None = None


class RenderResponse(BaseModel):
    pages: list[MineruPage]
    page_count: int
