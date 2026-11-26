from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class TableIngestExtra(BaseModel):
    rows: list[dict[str, Any]] = Field(default_factory=list)
    catalog: list[dict[str, Any]] = Field(default_factory=list)
    table_kind: str | None = None
    schema_text: str | None = None


class TableIngestRequest(BaseModel):
    group_id: str
    document_id: str
    filename: str | None = None
    rows: list[dict[str, Any]] = Field(default_factory=list)
    catalog: list[dict[str, Any]] = Field(default_factory=list)
    table_kind: str | None = None
    schema_text: str | None = None
    extra_tables: list[TableIngestExtra] = Field(default_factory=list)


class TableIngestResponse(BaseModel):
    document_id: str
    row_count: int
    catalog_count: int
    extra_row_count: int = 0


class TableQueryRequest(BaseModel):
    group_id: str
    query: str
    document_id: str | None = None
    document_ids: list[str] | None = None
    questions: list[str] = Field(default_factory=list)
    sql: str | None = None
    limit: int | None = None
    table_kind: str | None = None


class TableQueryResponse(BaseModel):
    sql: str
    columns: list[str]
    rows: list[list[Any]]
    row_count: int
    repaired: bool = False
    error: str | None = None


class TableDeleteResponse(BaseModel):
    deleted: int
