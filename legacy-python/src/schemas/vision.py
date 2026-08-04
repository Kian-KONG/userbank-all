from pydantic import BaseModel, Field


class VisionPageInput(BaseModel):
    page_number: int = Field(ge=1)
    image_base64: str = Field(min_length=1)


class VisionDescribeRequest(BaseModel):
    pages: list[VisionPageInput] = Field(min_length=1)


class VisionDescribeResponse(BaseModel):
    descriptions: list[str]
