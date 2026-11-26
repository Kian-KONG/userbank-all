from __future__ import annotations

import json
import logging
import re
import shutil
import tempfile
import threading
from pathlib import Path
from typing import Any

import duckdb
import httpx
from starlette.concurrency import run_in_threadpool

from src.core.config import Settings
from src.core.exceptions import BadRequestError, NotFoundError

logger = logging.getLogger(__name__)

SAFE_ID = re.compile(r"^[A-Za-z0-9._-]+$")
FORBIDDEN_SQL = re.compile(
    r"\b(insert|update|delete|merge|drop|alter|create|truncate|copy|"
    r"attach|detach|install|load|pragma|export|import|checkpoint|vacuum|"
    r"begin|commit|rollback|transaction|prepare|execute|call|secret|"
    r"grant|revoke|set|reset|use)\b",
    re.I,
)
UNSAFE_CALL = re.compile(
    r"\b(read_\w+|glob|file_|copy_database|postgres_scan|sqlite_scan|delta_scan|"
    r"parquet_scan|json_scan|csv_scan|sniff_csv|iceberg_scan|query_table)\s*\(",
    re.I,
)
# DuckDB replacement scans: FROM/JOIN followed by a string literal reads an
# arbitrary file without any scan function (SELECT * FROM '/etc/passwd').
REPLACEMENT_SCAN = re.compile(r"\b(from|join)\s*'", re.I)
LEADING_OK = re.compile(r"^\s*(with|select)\b", re.I)
SQL_FENCE = re.compile(r"```(?:sql)?\s*(.*?)```", re.I | re.S)

SCHEMA_TEXT = """Table survey (
  document_id VARCHAR,
  source_file VARCHAR,
  sheet VARCHAR,
  question VARCHAR,   -- exact question or feature text from the catalog
  option VARCHAR,     -- answer / row label (e.g. 21-34, Must Have, Somewhat favorable)
  country VARCHAR,    -- market name as stored (Japan, USA, HongKong, Hong Kong, Global, Overall, …)
  cluster INTEGER,    -- segment id as stored, or NULL for the country/market total
  metric VARCHAR,     -- 'count' (headcount) or 'pct' (column share as a 0-1 fraction)
  value DOUBLE
)
HongKong and Hong Kong refer to the same market; match either with country IN ('HongKong','Hong Kong').
Country totals use cluster IS NULL (never cluster = NULL).
Percent questions must filter metric = 'pct'. Count / n / base questions use metric = 'count'.
Likert / importance batteries store the feature in question and the rating in option
(e.g. question = 'Warranty Period', option = 'Must Have').
For rankings skip option IN ('Total', 'Base n') and skip country IN ('Overall') unless asked.
Report metric='pct' to humans as a percentage (value * 100, one decimal).
"""

TABLE_PARQUET = "table.parquet"
LEGACY_PARQUET = "crosstab.parquet"
GENERIC_PARQUET = "generic.parquet"
GENERIC_CATALOG = "generic_catalog.json"


def sql_view_name(table_kind: str) -> str:
    return "survey" if table_kind == "survey" else "data"


def _normalize_kind(raw: str | None, *, default: str = "survey") -> str:
    if raw is None or not str(raw).strip():
        return default
    kind = str(raw).strip().lower()
    if kind not in {"survey", "generic"}:
        return "generic"
    return kind


def _safe_id(value: str, label: str) -> str:
    text = (value or "").strip()
    if (
        not text
        or not SAFE_ID.match(text)
        or text in {".", ".."}
        or ".." in text
    ):
        raise BadRequestError(f"invalid {label}")
    return text


def tables_root(settings: Settings) -> Path:
    path = Path(settings.tables_dir).expanduser()
    if not path.is_absolute():
        path = Path.cwd() / path
    path.mkdir(parents=True, exist_ok=True)
    return path


def document_dir(settings: Settings, group_id: str, document_id: str) -> Path:
    root = tables_root(settings).resolve()
    dest = (
        root / _safe_id(group_id, "group_id") / _safe_id(document_id, "document_id")
    ).resolve()
    if not dest.is_relative_to(root):
        raise BadRequestError("invalid document path")
    return dest


def parquet_path(
    settings: Settings,
    group_id: str,
    document_id: str,
    table_kind: str | None = None,
) -> Path:
    dest = document_dir(settings, group_id, document_id)
    requested = _normalize_kind(table_kind) if table_kind else None
    if requested == "generic":
        extra = dest / GENERIC_PARQUET
        if extra.is_file():
            return extra
    modern = dest / TABLE_PARQUET
    if modern.is_file():
        return modern
    legacy = dest / LEGACY_PARQUET
    if legacy.is_file():
        return legacy
    return modern


def catalog_path(
    settings: Settings,
    group_id: str,
    document_id: str,
    table_kind: str | None = None,
) -> Path:
    dest = document_dir(settings, group_id, document_id)
    if table_kind == "generic":
        extra = dest / GENERIC_CATALOG
        if extra.is_file():
            return extra
    return dest / "question_catalog.json"


def list_table_documents(settings: Settings, group_id: str) -> list[str]:
    group_dir = tables_root(settings) / _safe_id(group_id, "group_id")
    if not group_dir.is_dir():
        return []
    docs: list[str] = []
    for child in sorted(group_dir.iterdir()):
        if child.is_dir() and (
            (child / TABLE_PARQUET).is_file() or (child / LEGACY_PARQUET).is_file()
        ):
            docs.append(child.name)
    return docs


def ingest_table(
    settings: Settings,
    *,
    group_id: str,
    document_id: str,
    rows: list[dict[str, Any]],
    catalog: list[dict[str, Any]] | None = None,
    filename: str | None = None,
    table_kind: str | None = None,
    schema_text: str | None = None,
    extra_tables: list[dict[str, Any]] | None = None,
) -> dict[str, int]:
    if not rows:
        raise BadRequestError("rows is required")
    kind = _normalize_kind(table_kind)
    dest = document_dir(settings, group_id, document_id)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if kind == "generic":
        normalized = [_normalize_generic_row(row, document_id, filename) for row in rows]
        stored_schema = (schema_text or "").strip() or _generic_schema_from_rows(normalized)
    else:
        normalized = [_normalize_row(row, document_id, filename) for row in rows]
        stored_schema = (schema_text or "").strip() or SCHEMA_TEXT
    # Stage every artifact in a sibling temp dir, then swap it in with one
    # rename. A failure mid-write must never leave new data with old meta.
    staging = Path(tempfile.mkdtemp(prefix=".tmp-", dir=dest.parent))
    backup: Path | None = None
    try:
        _write_parquet(staging / TABLE_PARQUET, normalized)
        (staging / "question_catalog.json").write_text(
            json.dumps(catalog or [], ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        extra_meta, extra_row_count = _ingest_extra_tables(
            staging, extra_tables, document_id, filename, primary_kind=kind
        )
        meta = {
            "filename": filename,
            "row_count": len(normalized),
            "table_kind": kind,
            "schema_text": stored_schema,
            "extra_tables": extra_meta,
        }
        (staging / "meta.json").write_text(
            json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        # Legacy crosstab files are superseded by table.parquet; the staged
        # dir simply does not contain them, so the swap drops them.
        if dest.exists():
            backup = Path(tempfile.mkdtemp(prefix=".bak-", dir=dest.parent)) / "prev"
            dest.rename(backup)
        try:
            staging.rename(dest)
        except BaseException:
            if backup is not None:
                backup.rename(dest)
            raise
        if backup is not None:
            shutil.rmtree(backup.parent, ignore_errors=True)
    finally:
        shutil.rmtree(staging, ignore_errors=True)
    return {
        "row_count": len(normalized),
        "catalog_count": len(catalog or []),
        "extra_row_count": extra_row_count,
    }


def _write_parquet(parquet: Path, rows: list[dict[str, Any]]) -> None:
    jsonl = parquet.with_name(parquet.stem + ".ingest.jsonl")
    with jsonl.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")
    escaped = str(jsonl).replace("'", "''")
    parquet_escaped = str(parquet).replace("'", "''")
    con = duckdb.connect(database=":memory:")
    try:
        con.execute(
            f"COPY (SELECT * FROM read_json_auto('{escaped}', format='newline_delimited')) "
            f"TO '{parquet_escaped}' (FORMAT PARQUET)"
        )
    finally:
        con.close()
        jsonl.unlink(missing_ok=True)


def _ingest_extra_tables(
    dest: Path,
    extra_tables: list[dict[str, Any]] | None,
    document_id: str,
    filename: str | None,
    *,
    primary_kind: str,
) -> tuple[list[dict[str, Any]], int]:
    # All generic extras share one generic.parquet, so merge their rows and
    # catalogs before writing; writing per-extra would overwrite earlier ones
    # while extra_row_count kept accumulating.
    merged_rows: list[dict[str, Any]] = []
    merged_catalog: list[dict[str, Any]] = []
    explicit_schemas: list[str] = []
    for extra in extra_tables or []:
        extra_rows = extra.get("rows") or extra.get("sql_rows") or []
        if not extra_rows:
            continue
        extra_kind = _normalize_kind(extra.get("table_kind"), default="generic")
        if extra_kind == primary_kind or extra_kind != "generic":
            continue
        merged_rows.extend(
            _normalize_generic_row(row, document_id, filename) for row in extra_rows
        )
        merged_catalog.extend(extra.get("catalog") or [])
        extra_schema = str(extra.get("schema_text") or "").strip()
        if extra_schema:
            explicit_schemas.append(extra_schema)
    if not merged_rows:
        (dest / GENERIC_PARQUET).unlink(missing_ok=True)
        (dest / GENERIC_CATALOG).unlink(missing_ok=True)
        return [], 0
    if len(explicit_schemas) == 1:
        stored_schema = explicit_schemas[0]
    else:
        # Zero or several explicit schemas: infer one schema over all rows.
        stored_schema = _generic_schema_from_rows(merged_rows)
    _write_parquet(dest / GENERIC_PARQUET, merged_rows)
    (dest / GENERIC_CATALOG).write_text(
        json.dumps(merged_catalog, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    extra_meta = [
        {
            "table_kind": "generic",
            "row_count": len(merged_rows),
            "schema_text": stored_schema,
        }
    ]
    return extra_meta, len(merged_rows)


def delete_table(settings: Settings, group_id: str, document_id: str) -> int:
    dest = document_dir(settings, group_id, document_id)
    if not dest.is_dir():
        return 0
    shutil.rmtree(dest)
    return 1


def _normalize_row(
    row: dict[str, Any], document_id: str, filename: str | None
) -> dict[str, Any]:
    cluster = row.get("cluster")
    if cluster is not None and str(cluster).strip() != "":
        try:
            cluster = int(cluster)
        except (TypeError, ValueError):
            raise BadRequestError(f"invalid cluster value: {cluster!r}") from None
    else:
        cluster = None
    value = row.get("value")
    try:
        value = float(value)
    except (TypeError, ValueError):
        value = None
    metric = str(row.get("metric") or "").strip().lower()
    if metric not in {"count", "pct"}:
        metric = "pct" if "pct" in metric or "percent" in metric else "count"
    return {
        "document_id": str(row.get("document_id") or document_id),
        "source_file": str(row.get("source_file") or filename or ""),
        "sheet": str(row.get("sheet") or ""),
        "question": str(row.get("question") or ""),
        "option": str(row.get("option") or ""),
        "country": str(row.get("country") or ""),
        "cluster": cluster,
        "metric": metric,
        "value": value,
    }


def _normalize_generic_row(
    row: dict[str, Any], document_id: str, filename: str | None
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "document_id": str(row.get("document_id") or document_id),
        "source_file": str(row.get("source_file") or filename or ""),
        "sheet": str(row.get("sheet") or ""),
    }
    excel_row = row.get("excel_row")
    if excel_row is not None and str(excel_row).strip() != "":
        try:
            out["excel_row"] = int(excel_row)
        except (TypeError, ValueError):
            # Keep the column integer-typed; a stray string would make the
            # parquet column a mixed-type union.
            out["excel_row"] = None
    reserved = {"document_id", "source_file", "sheet", "excel_row"}
    for key, value in row.items():
        name = str(key)
        if name in reserved:
            continue
        out[name] = value
    return out


def _generic_schema_from_rows(rows: list[dict[str, Any]]) -> str:
    keys: list[str] = []
    seen: set[str] = set()
    for row in rows:
        for key in row:
            if key not in seen:
                seen.add(key)
                keys.append(str(key))
    lines = [f"  {key} VARCHAR," for key in keys]
    return (
        "Table data (\n"
        + "\n".join(lines)
        + "\n)\nThe DuckDB view is named data. Use only these columns; do not invent names.\n"
    )


def _load_meta(settings: Settings, group_id: str, document_id: str) -> dict[str, Any]:
    fallback = {"table_kind": "survey", "schema_text": SCHEMA_TEXT, "extra_tables": []}
    path = document_dir(settings, group_id, document_id) / "meta.json"
    if not path.is_file():
        return dict(fallback)
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return dict(fallback)
    if not isinstance(loaded, dict):
        return dict(fallback)
    raw = loaded.get("table_kind")
    if raw is None or str(raw).strip() == "":
        kind = "survey"
    else:
        kind = str(raw).strip().lower()
        if kind not in {"survey", "generic"}:
            kind = "generic"
    schema = str(loaded.get("schema_text") or "").strip() or (
        SCHEMA_TEXT if kind == "survey" else ""
    )
    extras = loaded.get("extra_tables")
    if not isinstance(extras, list):
        extras = []
    return {"table_kind": kind, "schema_text": schema, "extra_tables": extras}


def _document_has_kind(meta: dict[str, Any], kind: str) -> bool:
    if str(meta.get("table_kind") or "survey") == kind:
        return True
    for extra in meta.get("extra_tables") or []:
        if isinstance(extra, dict) and extra.get("table_kind") == kind:
            return True
    return False


def _schema_for_kind(meta: dict[str, Any], kind: str) -> str | None:
    if str(meta.get("table_kind") or "survey") == kind:
        text = str(meta.get("schema_text") or "").strip()
        return text or None
    for extra in meta.get("extra_tables") or []:
        if isinstance(extra, dict) and extra.get("table_kind") == kind:
            text = str(extra.get("schema_text") or "").strip()
            return text or None
    return None


def extract_sql(text: str) -> str:
    blob = (text or "").strip()
    fenced = SQL_FENCE.search(blob)
    if fenced:
        blob = fenced.group(1).strip()
    blob = blob.strip().rstrip(";")
    return blob.strip()


def validate_sql(sql: str, limit: int) -> str:
    statement = extract_sql(sql)
    if not statement:
        raise BadRequestError("empty SQL")
    if ";" in statement:
        raise BadRequestError("multiple SQL statements are not allowed")
    if not LEADING_OK.search(statement):
        raise BadRequestError("only SELECT / WITH queries are allowed")
    if (
        FORBIDDEN_SQL.search(statement)
        or UNSAFE_CALL.search(statement)
        or REPLACEMENT_SCAN.search(statement)
    ):
        raise BadRequestError("SQL contains a disallowed statement")
    if not re.search(r"\blimit\b", statement, re.I):
        statement = f"SELECT * FROM ({statement}) AS limited_rows LIMIT {int(limit)}"
    return statement


def _load_catalogs(
    settings: Settings,
    group_id: str,
    document_ids: list[str],
    table_kind: str | None = None,
) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    for document_id in document_ids:
        path = catalog_path(settings, group_id, document_id, table_kind)
        if not path.is_file():
            continue
        try:
            loaded = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            logger.warning("Skipping corrupt catalog JSON: %s", path)
            continue
        if isinstance(loaded, list):
            entries.extend(loaded)
    return entries


def _schema_prompt(
    catalog: list[dict[str, Any]],
    questions: list[str],
    *,
    table_kind: str = "survey",
    schema_text: str | None = None,
) -> str:
    constraint = [q.strip() for q in questions if q and q.strip()]
    if table_kind == "generic":
        parts = [
            (schema_text or "").strip()
            or "Table data with inferred spreadsheet columns. The view is named data."
        ]
        for entry in catalog[:12]:
            sheet = entry.get("sheet")
            cols = entry.get("sql_columns") or entry.get("columns") or []
            if cols:
                label = f"Sheet {sheet}: " if sheet else ""
                parts.append(label + ", ".join(str(item) for item in cols))
        if constraint:
            parts.append(
                "Retrieved catalog hints (copy matching strings exactly in WHERE):\n"
                + "\n".join(f"- {q}" for q in constraint[:12])
            )
        return "\n".join(parts)
    countries: set[str] = set()
    question_lines: list[str] = []
    for entry in catalog:
        countries.update(str(item) for item in (entry.get("countries") or []) if item)
        question_lines.append(str(entry.get("question") or "").strip())
    question_lines = [q for q in question_lines if q]
    preview = question_lines[:40]
    parts = [(schema_text or "").strip() or SCHEMA_TEXT]
    if countries:
        parts.append("Known countries: " + ", ".join(sorted(countries)))
    if constraint:
        parts.append(
            "Retrieved catalog hints (use only if they match the user question; "
            "copy matching strings exactly in WHERE):\n"
            + "\n".join(f"- {q}" for q in constraint[:12])
        )
    elif preview:
        parts.append("Sample questions:\n" + "\n".join(f"- {q}" for q in preview))
    return "\n".join(parts)


def _redact_upstream_text(text: str) -> str:
    """Collapse whitespace and strip credential-looking tokens from upstream bodies."""
    collapsed = " ".join((text or "").split())
    collapsed = re.sub(r"(?i)bearer\s+[\w.~+/-]+", "Bearer [redacted]", collapsed)
    collapsed = re.sub(r"\b(?:sk|api|key)-[A-Za-z0-9_-]{8,}\b", "[redacted]", collapsed)
    collapsed = re.sub(
        r"""(?i)((?:api[_-]?key|token|secret|authorization)["']?\s*[:=]\s*["']?)[^\s"',}]+""",
        r"\1[redacted]",
        collapsed,
    )
    return collapsed


async def generate_sql(
    settings: Settings,
    *,
    question: str,
    catalog: list[dict[str, Any]],
    questions: list[str],
    error: str | None = None,
    previous_sql: str | None = None,
    table_kind: str = "survey",
    schema_text: str | None = None,
) -> str:
    if not settings.llm_api_key.strip():
        raise BadRequestError("LLM_API_KEY is required to generate table SQL")
    schema = _schema_prompt(
        catalog,
        questions,
        table_kind=table_kind,
        schema_text=schema_text,
    )
    view = sql_view_name(table_kind)
    user = (
        f"Write one DuckDB SQL query against table {view} that answers the question.\n"
        "Return only SQL.\n\n"
        f"{schema}\n\nQuestion: {question.strip()}"
    )
    if error and previous_sql:
        user += (
            f"\n\nThe previous SQL failed:\n{previous_sql}\nError: {error}\n"
            "Rewrite a valid query."
        )
    timeout_s = max(15, settings.table_query_timeout_ms / 1000)
    async with httpx.AsyncClient(timeout=timeout_s) as client:
        resp = await client.post(
            settings.llm_api_url,
            json={
                "model": settings.llm_sql_model or settings.llm_model,
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "You are a careful DuckDB SQL generator. "
                            f"Use only the {view} table. Never write DDL or multiple statements."
                        ),
                    },
                    {"role": "user", "content": user},
                ],
                "temperature": 0,
                "max_tokens": 800,
            },
            headers={
                "Authorization": f"Bearer {settings.llm_api_key}",
                "Content-Type": "application/json",
            },
        )
    if resp.is_error:
        # Log the full upstream body, but only surface a short redacted hint:
        # upstream errors can echo prompts, keys, or internal hostnames.
        logger.warning(
            "SQL LLM HTTP %s: %s", resp.status_code, resp.text.strip()[:2000]
        )
        hint = _redact_upstream_text(resp.text)[:200] or resp.reason_phrase
        raise BadRequestError(f"SQL LLM HTTP {resp.status_code}: {hint}")
    content = resp.json()["choices"][0]["message"]["content"]
    return extract_sql(str(content or ""))


def execute_sql(
    settings: Settings,
    *,
    group_id: str,
    document_ids: list[str],
    sql: str,
    limit: int,
    table_kind: str = "survey",
) -> tuple[list[str], list[list[Any]]]:
    paths = [
        parquet_path(settings, group_id, document_id, table_kind)
        for document_id in document_ids
    ]
    missing = [str(path) for path in paths if not path.is_file()]
    if missing:
        raise NotFoundError("table not found for the retrieved document")
    quoted = ", ".join("'" + str(path).replace("'", "''") + "'" for path in paths)
    statement = validate_sql(sql, limit)
    timeout_s = max(1.0, settings.table_query_timeout_ms / 1000)
    view = sql_view_name(table_kind)
    con = duckdb.connect(database=":memory:")
    try:
        # Materialize the parquet into an in-memory table, then lock the
        # connection down: with enable_external_access=false DuckDB itself
        # rejects replacement scans, *_scan functions, COPY TO, ATTACH and
        # extension installs, regardless of what the regex blacklist misses.
        con.execute(
            f'CREATE TABLE "{view}" AS SELECT * FROM read_parquet([{quoted}], union_by_name=true)'
        )
        con.execute("SET enable_external_access=false")
        con.execute("SET autoinstall_known_extensions=false")
        con.execute("SET autoload_known_extensions=false")
        holder: dict[str, Any] = {}
        worker: threading.Thread | None = None

        def _run() -> None:
            try:
                result = con.execute(statement)
                holder["columns"] = [col[0] for col in result.description]
                holder["rows"] = [list(row) for row in result.fetchall()]
            except Exception as exc:  # noqa: BLE001
                holder["error"] = exc

        worker = threading.Thread(target=_run, daemon=True)
        worker.start()
        worker.join(timeout_s)
        timed_out = worker.is_alive()
        if timed_out:
            con.interrupt()
            # Give the worker a grace period to observe the interrupt before
            # closing the connection; closing under a running execute can
            # crash or leak the thread.
            worker.join(2.0)
        if "error" in holder:
            raise holder["error"]
        if timed_out:
            raise BadRequestError("table SQL timed out")
        return holder.get("columns") or [], holder.get("rows") or []
    finally:
        if worker is None or not worker.is_alive():
            con.close()


def resolve_document_ids(
    settings: Settings,
    group_id: str,
    document_id: str | None,
    document_ids: list[str] | None,
) -> list[str]:
    if document_ids:
        return [_safe_id(item, "document_id") for item in document_ids]
    if document_id:
        return [_safe_id(document_id, "document_id")]
    found = list_table_documents(settings, group_id)
    if not found:
        raise NotFoundError("no table for this organization")
    return found


async def query_table(
    settings: Settings,
    *,
    group_id: str,
    question: str,
    document_id: str | None = None,
    document_ids: list[str] | None = None,
    questions: list[str] | None = None,
    sql: str | None = None,
    limit: int | None = None,
    table_kind: str | None = None,
) -> dict[str, Any]:
    docs = resolve_document_ids(settings, group_id, document_id, document_ids)
    cap = min(max(1, limit or settings.table_query_limit), 200)
    requested = _normalize_kind(table_kind, default="generic") if table_kind else None
    meta = _load_meta(settings, group_id, docs[0]) if docs else {"table_kind": "survey"}
    effective_kind = requested or str(meta.get("table_kind") or "survey")
    matching = [
        doc
        for doc in docs
        if _document_has_kind(_load_meta(settings, group_id, doc), effective_kind)
    ]
    if matching:
        docs = matching
    elif requested:
        raise NotFoundError("table not found for the retrieved document")
    schema_text = (
        _schema_for_kind(_load_meta(settings, group_id, docs[0]), effective_kind)
        if docs
        else None
    )
    catalog = _load_catalogs(settings, group_id, docs, effective_kind)
    repaired = False
    last_error: str | None = None
    statement = (sql or "").strip()
    if not statement:
        statement = await generate_sql(
            settings,
            question=question,
            catalog=catalog,
            questions=questions or [],
            table_kind=effective_kind,
            schema_text=schema_text,
        )
    executed = validate_sql(statement, cap)
    try:
        columns, rows = await run_in_threadpool(
            execute_sql,
            settings,
            group_id=group_id,
            document_ids=docs,
            sql=executed,
            limit=cap,
            table_kind=effective_kind,
        )
    except Exception as exc:  # noqa: BLE001
        last_error = str(exc)
        if sql:
            raise BadRequestError(last_error) from exc
        repaired = True
        statement = await generate_sql(
            settings,
            question=question,
            catalog=catalog,
            questions=questions or [],
            error=last_error,
            previous_sql=executed,
            table_kind=effective_kind,
            schema_text=schema_text,
        )
        executed = validate_sql(statement, cap)
        columns, rows = await run_in_threadpool(
            execute_sql,
            settings,
            group_id=group_id,
            document_ids=docs,
            sql=executed,
            limit=cap,
            table_kind=effective_kind,
        )
    return {
        "sql": executed,
        "columns": columns,
        "rows": rows,
        "row_count": len(rows),
        "repaired": repaired,
        "error": None,
    }
