from __future__ import annotations

import gzip
import json
from pathlib import Path
from typing import Any

TABLE_ROWS_FILES = ("table_rows.jsonl.gz", "crosstab_long.jsonl.gz")
GENERIC_ROWS_FILE = "generic_rows.jsonl.gz"
GENERIC_CATALOG_FILE = "generic_catalog.json"


def table_rows_path(directory: Path) -> Path | None:
    for name in TABLE_ROWS_FILES:
        path = directory / name
        if path.is_file():
            return path
    return None


def resolve_table_kind(meta: dict[str, Any] | None) -> tuple[str, Any]:
    """Old bundles without table_meta.json are survey tables."""
    if not isinstance(meta, dict):
        return "survey", None
    raw = meta.get("table_kind")
    if raw is None or str(raw).strip() == "":
        kind = "survey"
    else:
        kind = str(raw).strip().lower()
        if kind not in {"survey", "generic"}:
            kind = "generic"
    schema_text = meta.get("schema_text")
    return kind, schema_text


def _read_jsonl_gz(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with gzip.open(path, "rt", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            rows.append(json.loads(line))
    return rows


def load_extra_tables(directory: Path, meta: dict[str, Any] | None) -> list[dict[str, Any]]:
    listed: list[Any] = []
    if isinstance(meta, dict) and isinstance(meta.get("extra_tables"), list):
        listed = list(meta["extra_tables"])
    elif (directory / GENERIC_ROWS_FILE).is_file():
        listed = [{"table_kind": "generic", "rows_file": GENERIC_ROWS_FILE}]
    extras: list[dict[str, Any]] = []
    for extra in listed:
        if not isinstance(extra, dict):
            continue
        patched = dict(extra)
        if not str(patched.get("table_kind") or "").strip():
            patched["table_kind"] = "generic"
        kind, schema = resolve_table_kind(patched)
        rows_name = str(extra.get("rows_file") or GENERIC_ROWS_FILE)
        path = directory / rows_name
        if not path.is_file():
            continue
        rows = _read_jsonl_gz(path)
        if not rows:
            continue
        catalog: list[Any] = extra.get("catalog") if isinstance(extra.get("catalog"), list) else []
        catalog_name = extra.get("catalog_file") or GENERIC_CATALOG_FILE
        catalog_path = directory / str(catalog_name)
        if catalog_path.is_file():
            loaded = json.loads(catalog_path.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                catalog = loaded
        item: dict[str, Any] = {"rows": rows, "catalog": catalog, "table_kind": kind}
        if schema:
            item["schema_text"] = schema
        extras.append(item)
    return extras
