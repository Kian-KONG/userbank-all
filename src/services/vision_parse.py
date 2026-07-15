from __future__ import annotations

import json
import re
from typing import Any

from src.services.vision_prompt import build_vision_prompt


def extract_json_from_model_text(raw: str) -> Any:
    trimmed = raw.strip()
    try:
        return json.loads(trimmed)
    except json.JSONDecodeError:
        match = re.search(r"```(?:json)?\s*([\s\S]*?)```", trimmed)
        if match:
            return json.loads(match.group(1).strip())
        raise ValueError("Failed to parse vision model JSON response") from None


def parse_batch_vision_response(raw: str, expected_page_numbers: list[int]) -> list[str]:
    trimmed = raw.strip()
    if not trimmed:
        raise ValueError("Vision response empty")

    if len(expected_page_numbers) == 1:
        return [trimmed]

    by_section: dict[int, str] = {}
    section_pattern = re.compile(
        r"--- Page (\d+) ---\s*([\s\S]*?)(?=--- Page \d+ ---|$)"
    )
    for match in section_pattern.finditer(trimmed):
        by_section[int(match.group(1))] = match.group(2).strip()

    if by_section:
        return [
            _require_page_text(by_section, page_number)
            for page_number in expected_page_numbers
        ]

    parsed = extract_json_from_model_text(trimmed)
    if not isinstance(parsed, dict):
        raise ValueError("Vision response missing page sections")

    pages = parsed.get("pages")
    if not isinstance(pages, list):
        raise ValueError("Vision response missing page sections")

    by_page: dict[int, str] = {}
    for entry in pages:
        if not isinstance(entry, dict):
            continue
        page_number = entry.get("pageNumber")
        if isinstance(page_number, int):
            by_page[page_number] = json.dumps(entry, ensure_ascii=False)

    return [
        _require_page_text(by_page, page_number)
        for page_number in expected_page_numbers
    ]


def _require_page_text(mapping: dict[int, str], page_number: int) -> str:
    text = mapping.get(page_number)
    if not text:
        raise ValueError(f"Vision response missing description for page {page_number}")
    return text
