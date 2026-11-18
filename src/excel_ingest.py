from __future__ import annotations

import gzip
import json
from pathlib import Path
from typing import Any

from .excel.ir import load_workbook_tables
from .excel.layout import emit_table
from .excel.survey import (
    build_question_catalog,
    catalog_chunks,
    catalog_clusters,
    survey_schema_text,
    SURVEY_SCHEMA_TEXT,
)


SIDECAR_FILES = (
    "table_rows.jsonl.gz",
    "crosstab_long.jsonl.gz",
    "question_catalog.json",
    "table_meta.json",
    "generic_rows.jsonl.gz",
    "generic_catalog.json",
    "survey_extra_rows.jsonl.gz",
    "survey_extra_catalog.json",
)


def _clean_sidecars(work: Path) -> None:
    """Drop sidecars from a previous parse so re-parses never leak old tables."""
    for name in SIDECAR_FILES:
        (work / name).unlink(missing_ok=True)


def parse_tabular_input(
    input_path: Path,
    work: Path,
    track: str = "knowledge",
) -> Path:
    work.mkdir(parents=True, exist_ok=True)
    _clean_sidecars(work)
    name = input_path.name.lower()
    long_rows: list[dict[str, Any]] = []
    catalog: list[dict[str, Any]] = []
    table_kind: str | None = None
    schema_text: str | None = None
    extra_tables: list[dict[str, Any]] = []
    if name.endswith(".jsonl.gz") or name.endswith(".jsonl"):
        chunks = _load_jsonl(input_path)
    elif input_path.suffix.lower() in {".xlsx", ".xlsm"}:
        parsed = parse_excel_workbook_result(input_path, track=track)
        chunks = parsed["chunks"]
        long_rows = parsed["sql_rows"]
        catalog = parsed["catalog"]
        table_kind = parsed["table_kind"]
        schema_text = parsed["schema_text"]
        extra_tables = parsed.get("extra_tables") or []
    else:
        raise RuntimeError(f"unsupported tabular input: {input_path.name}")
    if not chunks:
        raise RuntimeError(f"no chunks produced from {input_path.name}")
    corpus = {
        "filename": input_path.name,
        "source_type": "excel",
        "chunks": chunks,
    }
    dest = work / "doc_corpus.json"
    dest.write_text(
        json.dumps(corpus, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )
    if long_rows:
        _write_jsonl_gz(work / "table_rows.jsonl.gz", long_rows)
        (work / "question_catalog.json").write_text(
            json.dumps(catalog, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        kind = table_kind if table_kind in {"survey", "generic"} else "generic"
        extra_meta = [
            item for extra in extra_tables if (item := _write_extra_table(work, extra))
        ]
        (work / "table_meta.json").write_text(
            json.dumps(
                {
                    "table_kind": kind,
                    "schema_text": schema_text
                    or (SURVEY_SCHEMA_TEXT if kind == "survey" else ""),
                    "extra_tables": extra_meta,
                },
                ensure_ascii=False,
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
    return dest


def excel_to_chunks(path: Path, track: str = "knowledge") -> list[dict[str, Any]]:
    chunks, _long_rows, _catalog = parse_excel_workbook(path, track=track)
    return chunks


def parse_excel_workbook(
    path: Path, track: str = "knowledge"
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    parsed = parse_excel_workbook_result(path, track=track)
    return parsed["chunks"], parsed["sql_rows"], parsed["catalog"]


def parse_excel_workbook_result(path: Path, track: str = "knowledge") -> dict[str, Any]:
    tables = load_workbook_tables(path)
    chunks: list[dict[str, Any]] = []
    survey_rows: list[dict[str, Any]] = []
    generic_rows: list[dict[str, Any]] = []
    generic_catalog: list[dict[str, Any]] = []
    generic_schemas: list[str] = []
    schema_text: str | None = None
    for table in tables:
        emitted = emit_table(table, path.name, track)
        if emitted.kind == "skipped":
            continue
        chunks.extend(emitted.chunks)
        if emitted.table_kind == "survey":
            survey_rows.extend(emitted.sql_rows)
            if emitted.schema_text:
                schema_text = emitted.schema_text
        elif emitted.table_kind == "generic":
            generic_rows.extend(emitted.sql_rows)
            generic_catalog.extend(emitted.catalog)
            if emitted.schema_text:
                generic_schemas.append(emitted.schema_text)
                if schema_text is None:
                    schema_text = emitted.schema_text
    catalog = build_question_catalog(survey_rows)
    chunks.extend(catalog_chunks(catalog, path.name))
    generic_schema = "\n\n".join(generic_schemas) if generic_schemas else schema_text
    extra_tables = []
    if survey_rows and generic_rows:
        extra_tables.append(
            {
                "table_kind": "generic",
                "sql_rows": generic_rows,
                "catalog": generic_catalog,
                "schema_text": generic_schema,
            }
        )
    if survey_rows:
        observed = catalog_clusters(catalog)
        return {
            "chunks": chunks,
            "sql_rows": survey_rows,
            "catalog": catalog,
            "table_kind": "survey",
            "schema_text": survey_schema_text(observed) if observed else (schema_text or SURVEY_SCHEMA_TEXT),
            "extra_tables": extra_tables,
        }
    return {
        "chunks": chunks,
        "sql_rows": generic_rows,
        "catalog": generic_catalog,
        "table_kind": "generic" if generic_rows else None,
        "schema_text": generic_schema,
        "extra_tables": [],
    }


def _write_extra_table(work: Path, extra: dict[str, Any]) -> dict[str, Any] | None:
    rows = extra.get("sql_rows") or extra.get("rows") or []
    if not rows:
        return None
    kind = extra.get("table_kind") if extra.get("table_kind") in {"survey", "generic"} else "generic"
    rows_name = "generic_rows.jsonl.gz" if kind == "generic" else "survey_extra_rows.jsonl.gz"
    catalog_name = "generic_catalog.json" if kind == "generic" else "survey_extra_catalog.json"
    _write_jsonl_gz(work / rows_name, rows)
    (work / catalog_name).write_text(
        json.dumps(extra.get("catalog") or [], ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return {
        "table_kind": kind,
        "schema_text": extra.get("schema_text") or "",
        "rows_file": rows_name,
        "catalog_file": catalog_name,
    }


def _write_jsonl_gz(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(path, "wt", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False, allow_nan=False) + "\n")


def _load_jsonl(path: Path) -> list[dict[str, Any]]:
    opener = gzip.open if path.name.lower().endswith(".gz") else open
    rows: list[dict[str, Any]] = []
    with opener(path, "rt", encoding="utf-8") as handle:
        for index, line in enumerate(handle):
            line = line.strip()
            if not line:
                continue
            parsed = json.loads(line)
            text = str(parsed.get("text") or "").strip()
            if not text:
                continue
            rows.append(
                {
                    "id": str(parsed.get("id") or f"row_{index}"),
                    "text": text,
                    "metadata": dict(parsed.get("metadata") or {}),
                }
            )
    return rows


__all__ = [
    "excel_to_chunks",
    "load_workbook_tables",
    "parse_excel_workbook",
    "parse_excel_workbook_result",
    "parse_tabular_input",
]
