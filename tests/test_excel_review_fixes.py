"""Regression tests for review findings C2/C3/H1-H5/M7/M10."""

import asyncio
import gzip
import io
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException, UploadFile

from src.excel.cells import is_number
from src.excel.ir import TableBlock, tables_from_grid
from src.excel.layout import emit_table
from src.excel.survey import (
    crosstab_records,
    materialize_crosstab_table,
    unpivot_crosstab_records,
)
from src.excel_ingest import (
    _write_jsonl_gz,
    parse_excel_workbook_result,
    parse_tabular_input,
)
from src.office import convert_office_to_pdf


def _write_grid_xlsx(path: Path, sheet_title: str, grid: list[list[object]]) -> None:
    from openpyxl import Workbook

    wb = Workbook()
    sheet = wb.active
    assert sheet is not None
    sheet.title = sheet_title
    for row_index, row in enumerate(grid, start=1):
        for col_index, value in enumerate(row, start=1):
            sheet.cell(row_index, col_index, value)
    wb.save(path)


def _labeled_crosstab_grid(stub_labels: list[str]) -> list[list[object]]:
    return [
        [*stub_labels, "USA", "Japan", "Global", "Global", "Global", "Global", "USA", "USA", "USA", "USA"],
        [None, None, None, None, None, None, 1, 2, 3, 4, 1, 2, 3, 4],
        ["What age group do you fall under?", "25-34", "Value", 1500, 120, 80, 40, 50, 30, 20, 10, 20, 40, 50],
        [None, None, "Column Percentage", 0.124, 0.12, 0.079, 0.1, 0.2, 0.15, 0.08, 0.05, 0.1, 0.2, 0.25],
    ]


# --- C2: labeled stub headers must not shift the whole crosstab ---


@pytest.mark.parametrize(
    "stub_labels",
    [
        ["问题", "选项", "指标", "总体"],
        ["Question", "Option", "Metric", "Overall"],
        ["QUESTION", "OPTION", "METRIC", "Overall"],
    ],
)
def test_crosstab_labeled_stub_headers_keep_alignment(stub_labels: list[str]) -> None:
    tables = tables_from_grid("Crosstabulation Counts & %", _labeled_crosstab_grid(stub_labels))
    assert len(tables) == 1
    assert emit_table(tables[0], "labeled.xlsx", "knowledge").kind == "crosstab"
    ready = materialize_crosstab_table(tables[0])
    assert ready.headers[:3] == ["question", "option", "metric"]
    assert ready.headers[3] == stub_labels[3]
    assert "USA cluster 1" in ready.headers
    assert "Global cluster 4" in ready.headers
    records = crosstab_records(ready)
    assert records
    assert all(r["question"] == "What age group do you fall under?" for r in records)
    assert all(r["option"] == "25-34" for r in records)
    rows = unpivot_crosstab_records(records, ready.sheet, "labeled.xlsx")
    assert rows
    assert all(r["country"] in {stub_labels[3], "USA", "Japan", "Global"} for r in rows)
    assert not any(r["country"] in {"问题", "Question", "QUESTION"} for r in rows)


def test_crosstab_records_match_stub_columns_case_insensitive() -> None:
    table = TableBlock(
        sheet="Counts",
        headers=["Question", "Option", "Metric", "USA", "USA cluster 1"],
        rows=[(3, ["Q1", "Yes", "Value", 10, 4])],
        start_row=1,
        end_row=3,
        kind="crosstab",
    )
    records = crosstab_records(table)
    assert len(records) == 1
    assert records[0]["question"] == "Q1"
    assert records[0]["option"] == "Yes"
    assert records[0]["metric"] == "Value"
    assert records[0]["measures"] == [("USA", "10"), ("USA cluster 1", "4")]


def test_crosstab_chinese_stub_aliases() -> None:
    table = TableBlock(
        sheet="Counts",
        headers=["问题", "选项", "指标", "USA"],
        rows=[(3, ["Q1", "是", "Value", 10])],
        start_row=1,
        end_row=3,
        kind="crosstab",
    )
    records = crosstab_records(table)
    assert records[0]["question"] == "Q1"
    assert records[0]["option"] == "是"
    assert records[0]["measures"] == [("USA", "10")]


# --- C3: two-column kv data rows must not be absorbed into the header band ---


def test_two_column_kv_rows_stay_data() -> None:
    grid = [
        ["Field", "Value"],
        ["Company", "Bosch"],
        ["Country", "Germany"],
        ["City", "Stuttgart"],
        ["Founded", 1886],
    ]
    tables = tables_from_grid("Profile", grid)
    assert len(tables) == 1
    assert tables[0].headers == ["Field", "Value"]
    assert [r[0] for r in tables[0].rows] == [2, 3, 4, 5]
    assert tables[0].rows[0][1] == ["Company", "Bosch"]
    assert emit_table(tables[0], "profile.xlsx", "knowledge").kind == "kv_form"


def test_two_column_kv_workbook_chunks_keep_all_rows(tmp_path: Path) -> None:
    path = tmp_path / "profile.xlsx"
    _write_grid_xlsx(
        path,
        "Profile",
        [
            ["Field", "Value"],
            ["Company", "Bosch"],
            ["Country", "Germany"],
            ["City", "Stuttgart"],
            ["Founded", 1886],
        ],
    )
    chunks = parse_excel_workbook_result(path)["chunks"]
    kv_texts = [c["text"] for c in chunks if c["metadata"].get("chunk_type") == "excel_kv"]
    assert len(kv_texts) == 4
    assert any("Company: Bosch" in t for t in kv_texts)
    assert any("Country: Germany" in t for t in kv_texts)
    assert any("City: Stuttgart" in t for t in kv_texts)


def test_multi_row_headers_on_wide_tables_still_join() -> None:
    grid = [
        ["Group", "Group", "Group"],
        ["Region", "Product", "Units"],
        ["EU", "Heat pump", 10],
        ["DE", "Boiler", 5],
    ]
    tables = tables_from_grid("Sales", grid)
    assert len(tables) == 1
    assert tables[0].headers == ["Group / Region", "Group / Product", "Group / Units"]
    assert [r[0] for r in tables[0].rows] == [3, 4]


# --- H2: option must not leak across questions ---


def test_option_resets_when_question_changes() -> None:
    table = TableBlock(
        sheet="Counts",
        headers=["question", "option", "metric", "USA"],
        rows=[
            (2, ["Q1", "Yes", "Value", 10]),
            (3, ["Q2", None, "Value", 20]),
        ],
        start_row=1,
        end_row=3,
        kind="crosstab",
    )
    records = crosstab_records(table)
    assert [(r["question"], r["option"]) for r in records] == [
        ("Q1", "Yes"),
        ("Q2", "Base n"),
    ]


def test_option_resets_in_single_stub_column_layout() -> None:
    table = TableBlock(
        sheet="Counts",
        headers=["question", "USA"],
        rows=[
            (2, ["Q1", None]),
            (3, ["Yes", 10]),
            (4, ["Q2", None]),
            (5, [None, 20]),
        ],
        start_row=1,
        end_row=5,
        kind="crosstab",
    )
    records = crosstab_records(table)
    assert [(r["question"], r["option"]) for r in records] == [
        ("Q1", "Yes"),
        ("Q2", "Base n"),
    ]


# --- H4: nan / inf must not crash or produce invalid JSON ---


def test_is_number_rejects_non_finite() -> None:
    assert not is_number("nan")
    assert not is_number("NaN")
    assert not is_number("inf")
    assert not is_number("-inf")
    assert not is_number("Infinity")
    assert is_number("1,234")
    assert is_number("0.5")
    assert is_number("-3")


def test_survey_nan_inf_cells_do_not_crash() -> None:
    table = TableBlock(
        sheet="Counts",
        headers=["question", "option", "metric", "USA", "USA cluster 1"],
        rows=[
            (2, ["Q1", "Yes", "Value", float("nan"), float("inf")]),
            (3, ["Q1", "No", "Value", 5, 2]),
        ],
        start_row=1,
        end_row=3,
        kind="crosstab",
    )
    records = crosstab_records(table)
    rows = unpivot_crosstab_records(records, table.sheet, "nan.xlsx")
    assert rows
    assert all(r["value"] in {5.0, 2.0} for r in rows)
    json.dumps(rows, allow_nan=False)


def test_generic_nan_cells_serialize_as_text(tmp_path: Path) -> None:
    table = TableBlock(
        sheet="Data",
        headers=["name", "score"],
        rows=[(2, ["a", float("nan")]), (3, ["b", float("inf")]), (4, ["c", 1.5])],
        start_row=1,
        end_row=4,
    )
    emitted = emit_table(table, "nan.xlsx", "knowledge")
    assert emitted.table_kind == "generic"
    dest = tmp_path / "table_rows.jsonl.gz"
    _write_jsonl_gz(dest, emitted.sql_rows)
    with gzip.open(dest, "rt", encoding="utf-8") as handle:
        lines = handle.read().splitlines()
    assert len(lines) == 3
    parsed = [json.loads(line) for line in lines]
    assert parsed[0]["score"] == "nan"
    assert parsed[1]["score"] == "inf"
    assert parsed[2]["score"] == 1.5


def test_generic_nan_workbook_parse_produces_valid_json(tmp_path: Path) -> None:
    path = tmp_path / "nan.xlsx"
    _write_grid_xlsx(path, "Data", [["name", "score"], ["a", "nan"], ["b", "inf"], ["c", 1.5]])
    dest = parse_tabular_input(path, tmp_path / "parse")
    corpus = json.loads(dest.read_text(encoding="utf-8"))
    assert corpus["chunks"]
    with gzip.open(dest.parent / "table_rows.jsonl.gz", "rt", encoding="utf-8") as handle:
        rows = [json.loads(line) for line in handle]
    assert rows[0]["score"] == "nan"
    assert rows[2]["score"] == 1.5


# --- H5: re-parse must clear stale sidecars ---


def test_reparse_clears_stale_sidecars(tmp_path: Path) -> None:
    work = tmp_path / "parse"
    sales = tmp_path / "sales.xlsx"
    _write_grid_xlsx(sales, "Sales", [["Region", "Units"], ["EU", 10]])
    parse_tabular_input(sales, work)
    assert (work / "table_rows.jsonl.gz").is_file()
    assert (work / "table_meta.json").is_file()

    notes = tmp_path / "notes.xlsx"
    _write_grid_xlsx(notes, "Notes", [["Just a note"], ["Another note"]])
    dest = parse_tabular_input(notes, work)
    corpus = json.loads(dest.read_text(encoding="utf-8"))
    assert corpus["filename"] == "notes.xlsx"
    for name in (
        "table_rows.jsonl.gz",
        "question_catalog.json",
        "table_meta.json",
        "generic_rows.jsonl.gz",
        "generic_catalog.json",
        "survey_extra_rows.jsonl.gz",
        "survey_extra_catalog.json",
    ):
        assert not (work / name).exists(), name


def test_reparse_survey_only_clears_generic_extra_sidecars(tmp_path: Path) -> None:
    from openpyxl import Workbook

    work = tmp_path / "parse"
    mixed = tmp_path / "mixed.xlsx"
    wb = Workbook()
    counts = wb.active
    assert counts is not None
    counts.title = "Crosstabulation Counts & %"
    for row_index, row in enumerate(_labeled_crosstab_grid(["question", "option", "metric", "Overall"]), start=1):
        for col_index, value in enumerate(row, start=1):
            counts.cell(row_index, col_index, value)
    sales = wb.create_sheet("Sales")
    sales["A1"] = "Region"
    sales["B1"] = "Units"
    sales["A2"] = "EU"
    sales["B2"] = 10
    wb.save(mixed)
    parse_tabular_input(mixed, work)
    assert (work / "generic_rows.jsonl.gz").is_file()
    assert (work / "generic_catalog.json").is_file()

    survey_only = tmp_path / "survey.xlsx"
    _write_grid_xlsx(
        survey_only,
        "Crosstabulation Counts & %",
        _labeled_crosstab_grid(["question", "option", "metric", "Overall"]),
    )
    parse_tabular_input(survey_only, work)
    assert (work / "table_rows.jsonl.gz").is_file()
    assert not (work / "generic_rows.jsonl.gz").exists()
    assert not (work / "generic_catalog.json").exists()
    meta = json.loads((work / "table_meta.json").read_text(encoding="utf-8"))
    assert meta["extra_tables"] == []


# --- H1: notes adapter must keep header-band text ---


def test_single_cell_notes_block_emits_chunk() -> None:
    tables = tables_from_grid("Notes", [["Only note text"]])
    assert len(tables) == 1
    chunks = emit_table(tables[0], "notes.xlsx", "knowledge").chunks
    assert len(chunks) == 1
    assert "Only note text" in chunks[0]["text"]
    assert chunks[0]["metadata"]["chunk_type"] == "excel_notes"


def test_notes_workbook_single_cell(tmp_path: Path) -> None:
    path = tmp_path / "notes.xlsx"
    _write_grid_xlsx(path, "Notes", [["Only note text"]])
    chunks = parse_excel_workbook_result(path)["chunks"]
    assert len(chunks) == 1
    assert "Only note text" in chunks[0]["text"]


# --- H3: chunk ids must be unique across blocks on the same sheet ---


def test_multiple_generic_blocks_same_sheet_have_unique_schema_ids(tmp_path: Path) -> None:
    path = tmp_path / "blocks.xlsx"
    _write_grid_xlsx(
        path,
        "Sales",
        [
            ["Region", "Units"],
            ["EU", 10],
            [None, None],
            ["Region", "Units"],
            ["US", 20],
        ],
    )
    chunks = parse_excel_workbook_result(path)["chunks"]
    schema_ids = [c["id"] for c in chunks if c["metadata"].get("chunk_type") == "excel_schema"]
    assert schema_ids == ["schema_Sales_1", "schema_Sales_4"]
    all_ids = [c["id"] for c in chunks]
    assert len(all_ids) == len(set(all_ids))


def test_multiple_notes_blocks_same_sheet_have_unique_ids(tmp_path: Path) -> None:
    path = tmp_path / "notes.xlsx"
    _write_grid_xlsx(
        path,
        "Notes",
        [["First note"], [None], ["Second note"]],
    )
    chunks = parse_excel_workbook_result(path)["chunks"]
    note_ids = [c["id"] for c in chunks if c["metadata"].get("chunk_type") == "excel_notes"]
    assert note_ids == ["Notes_notes_1", "Notes_notes_3"]


# --- M7: upload filename path traversal ---


def _resolve_upload(tmp_path: Path, filename: str) -> Path:
    from src import api

    settings = SimpleNamespace(work_dir=lambda: tmp_path)
    original = api.get_settings
    api.get_settings = lambda: settings
    try:
        upload = UploadFile(filename=filename, file=io.BytesIO(b"data"))
        return asyncio.run(api._resolve_input(upload, None))
    finally:
        api.get_settings = original


@pytest.mark.parametrize(
    "filename",
    ["../../evil.xlsx", "..\\..\\evil.xlsx", "/etc/evil.xlsx", "sub/dir/evil.xlsx"],
)
def test_upload_filename_is_basename_only(tmp_path: Path, filename: str) -> None:
    dest = _resolve_upload(tmp_path, filename)
    assert dest == tmp_path / "uploads" / "evil.xlsx"
    assert dest.read_bytes() == b"data"
    assert not (tmp_path.parent / "evil.xlsx").exists()


def test_upload_filename_dotdot_rejected(tmp_path: Path) -> None:
    with pytest.raises(HTTPException) as exc:
        _resolve_upload(tmp_path, "..")
    assert exc.value.status_code == 400


# --- M10: cached PDF must be reused even without soffice ---


def test_convert_cached_pdf_without_soffice(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import src.office as office

    monkeypatch.setattr(office, "soffice_bin", lambda: None)
    src = tmp_path / "deck.pptx"
    src.write_bytes(b"pptx")
    work = tmp_path / "office"
    work.mkdir()
    existing = work / "deck.pdf"
    existing.write_bytes(b"%PDF-1.4\n")
    assert convert_office_to_pdf(src, work) == existing


def test_convert_without_soffice_or_cache_still_raises(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import src.office as office

    monkeypatch.setattr(office, "soffice_bin", lambda: None)
    src = tmp_path / "deck.pptx"
    src.write_bytes(b"pptx")
    with pytest.raises(RuntimeError, match="soffice"):
        convert_office_to_pdf(src, tmp_path / "office")
