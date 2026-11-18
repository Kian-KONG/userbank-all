from __future__ import annotations

import math
import re
from typing import Any

_THOUSANDS = re.compile(r"^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$")


def cell_str(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def number_text(value: str) -> str:
    """Normalize a numeric string: strip only well-formed thousands commas.

    European decimals like "1,23" keep their comma and fail float(), so they
    stay text. Underscores are never treated as digit separators.
    """
    text = value.strip()
    if _THOUSANDS.match(text):
        text = text.replace(",", "")
    return text


def is_number(value: str) -> bool:
    if "_" in value:
        return False
    try:
        number = float(number_text(value))
    except ValueError:
        return False
    return math.isfinite(number)


def to_number(value: str) -> float:
    return float(number_text(value))


def filled_count(row: list[Any]) -> int:
    return sum(1 for v in row if cell_str(v))


def is_empty_row(row: list[Any]) -> bool:
    return filled_count(row) == 0


def mostly_numeric(row: list[Any]) -> bool:
    filled = [cell_str(v) for v in row if cell_str(v)]
    if not filled:
        return False
    numeric = sum(1 for v in filled if is_number(v))
    return numeric / len(filled) >= 0.5


def looks_like_header(row: list[Any]) -> bool:
    filled = [cell_str(v) for v in row if cell_str(v)]
    if len(filled) < 2:
        return False
    numeric = sum(1 for v in filled if is_number(v))
    return numeric / len(filled) <= 0.3


def looks_like_kv_data(row: list[Any]) -> bool:
    """A two-column key/value data row, e.g. ["Company", "Bosch"]."""
    filled = [cell_str(v) for v in row if cell_str(v)]
    if len(filled) != 2:
        return False
    key, value = filled
    if is_number(key):
        return False
    if len(key) > 24 or len(value) > 48:
        return False
    return True


def row_width(rows: list[tuple[int, list[Any]]]) -> int:
    if not rows:
        return 1
    return max(len(values) for _, values in rows)


def trim_rows(rows: list[tuple[int, list[Any]]], width: int) -> list[tuple[int, list[Any]]]:
    out: list[tuple[int, list[Any]]] = []
    for excel_row, values in rows:
        padded = list(values) + [None] * max(0, width - len(values))
        out.append((excel_row, padded[:width]))
    return out


def sql_ident(header: str, index: int) -> str:
    import re

    slug = re.sub(r"[^A-Za-z0-9_]+", "_", (header or "").strip())
    slug = re.sub(r"_+", "_", slug).strip("_")
    if not slug:
        slug = f"col_{index}"
    if slug[0].isdigit():
        slug = f"c_{slug}"
    return slug[:64]
