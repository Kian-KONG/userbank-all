"""Regression tests for review findings H6/H7/M1/M2/M4/M5/M6/M8/M9/M12/L1."""

import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

from src import pipeline
from src.excel.cells import is_number
from src.excel.ir import TableBlock, tables_from_grid
from src.excel.layout import emit_table
from src.excel.survey import (
    is_cluster_id_row,
    materialize_crosstab_table,
    repeating_int_cycle,
)
from src.excel_ingest import parse_excel_workbook_result
from src.pipeline import default_document_id, upload_bundle, write_jsonl_gz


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


# --- H6: data columns wider than the header band must be kept ---


def test_wider_data_columns_get_padded_headers() -> None:
    grid = [
        ["A", "B", None],
        ["x", 1, "extra"],
        ["y", 2, "more"],
    ]
    tables = tables_from_grid("Wide", grid)
    assert len(tables) == 1
    assert tables[0].headers == ["A", "B", "col_2"]
    assert tables[0].rows[0][1] == ["x", 1, "extra"]


def test_wider_data_columns_survive_chunks_and_sql(tmp_path: Path) -> None:
    path = tmp_path / "wide.xlsx"
    _write_grid_xlsx(path, "Wide", [["A", "B", None], ["x", 1, "extra"], ["y", 2, "more"]])
    parsed = parse_excel_workbook_result(path)
    row_chunks = [c for c in parsed["chunks"] if c["metadata"].get("chunk_type") == "excel_row"]
    assert row_chunks
    assert any("col_2: extra" in c["text"] for c in row_chunks)
    assert parsed["sql_rows"][0]["col_2"] == "extra"
    assert "col_2" in parsed["schema_text"]


# --- H7 / M4: single-country cluster runs and trailing partial cycles ---


def test_single_country_crosstab_is_recognized() -> None:
    grid = [
        [None, None, None, "USA", "USA", "USA", "USA", "USA"],
        [None, None, None, None, 1, 2, 3, 4],
        ["What age group do you fall under?", "25-34", "Value", 100, 10, 20, 30, 40],
        [None, None, "Column Percentage", 1, 0.1, 0.2, 0.3, 0.4],
    ]
    tables = tables_from_grid("Crosstabulation Counts & %", grid)
    assert len(tables) == 1
    # The numeric cluster row lands in the data area; the country row is the header.
    assert is_cluster_id_row(tables[0].rows[0][1], tables[0].header_rows[0])
    ready = materialize_crosstab_table(tables[0])
    assert "USA cluster 1" in ready.headers
    assert "USA cluster 4" in ready.headers
    emitted = emit_table(tables[0], "single.xlsx", "knowledge")
    assert emitted.table_kind == "survey"
    assert {row["cluster"] for row in emitted.sql_rows} == {None, 1, 2, 3, 4}


def test_single_country_crosstab_end_to_end(tmp_path: Path) -> None:
    path = tmp_path / "single.xlsx"
    _write_grid_xlsx(
        path,
        "Crosstabulation Counts & %",
        [
            [None, None, None, "USA", "USA", "USA", "USA", "USA"],
            [None, None, None, None, 1, 2, 3, 4],
            ["What age group do you fall under?", "25-34", "Value", 100, 10, 20, 30, 40],
            [None, None, "Column Percentage", 1, 0.1, 0.2, 0.3, 0.4],
        ],
    )
    parsed = parse_excel_workbook_result(path)
    assert parsed["table_kind"] == "survey"
    clusters = {row["cluster"] for row in parsed["sql_rows"]}
    assert clusters == {None, 1, 2, 3, 4}
    assert any(
        row["country"] == "USA" and row["cluster"] == 4 and row["metric"] == "pct"
        for row in parsed["sql_rows"]
    )


def test_single_cycle_requires_single_country_context() -> None:
    cluster_row = [None, None, 1, 2, 3, 4]
    assert not is_cluster_id_row(cluster_row)
    assert not is_cluster_id_row(cluster_row, [None, None, "USA", "USA", "Japan", "Japan"])
    assert is_cluster_id_row(cluster_row, [None, None, "USA", "USA", "USA", "USA"])


def test_trailing_partial_cycle_is_tolerated() -> None:
    assert repeating_int_cycle([1, 2, 3, 4, 1, 2, 3]) == [1, 2, 3, 4]
    grid = [
        [None, None, "Global", "Global", "Global", "Global", "Global", "Global", "Global"],
        [None, None, 1, 2, 3, 4, 1, 2, 3],
        ["Q1", "Yes", 10, 20, 30, 40, 5, 15, 25],
    ]
    tables = tables_from_grid("Crosstabulation Counts & %", grid)
    ready = materialize_crosstab_table(tables[0])
    assert "Global cluster 4" in ready.headers
    emitted = emit_table(tables[0], "partial.xlsx", "knowledge")
    assert emitted.table_kind == "survey"
    assert {row["cluster"] for row in emitted.sql_rows} == {1, 2, 3, 4}


# --- M1: reserved provenance column names must not be overwritten ---


def test_reserved_header_names_are_renamed_in_sql() -> None:
    table = TableBlock(
        sheet="RealSheet",
        headers=["sheet", "excel_row", "source_file", "value"],
        rows=[(2, ["FakeSheet", 999, "fake.xlsx", 5])],
        start_row=1,
        end_row=2,
    )
    emitted = emit_table(table, "real.xlsx", "knowledge")
    row = emitted.sql_rows[0]
    assert row["sheet"] == "RealSheet"
    assert row["excel_row"] == 2
    assert row["source_file"] == "real.xlsx"
    assert row["sheet_2"] == "FakeSheet"
    assert row["excel_row_2"] == 999
    assert row["source_file_2"] == "fake.xlsx"
    assert row["value"] == 5.0
    assert "sheet_2" in emitted.schema_text
    assert emitted.catalog[0]["sql_columns"][:3] == ["sheet_2", "excel_row_2", "source_file_2"]


# --- M2: mixed-type columns keep one type for every row ---


def test_mixed_column_stores_all_values_as_text() -> None:
    table = TableBlock(
        sheet="Data",
        headers=["name", "score"],
        rows=[(2, ["a", 1]), (3, ["b", 2]), (4, ["c", "n/a"]), (5, ["d", 4])],
        start_row=1,
        end_row=5,
    )
    emitted = emit_table(table, "mixed.xlsx", "knowledge")
    scores = [row["score"] for row in emitted.sql_rows]
    # The column type is fixed up front (VARCHAR); numeric-looking cells may
    # still be stored as numbers, but the schema no longer flips mid-stream.
    assert scores[2] == "n/a"
    assert "score VARCHAR" in emitted.schema_text
    assert "score DOUBLE" not in emitted.schema_text


def test_numeric_column_stays_numeric() -> None:
    table = TableBlock(
        sheet="Data",
        headers=["name", "score"],
        rows=[(2, ["a", 1]), (3, ["b", 2.5]), (4, ["c", None])],
        start_row=1,
        end_row=4,
    )
    emitted = emit_table(table, "num.xlsx", "knowledge")
    assert [row["score"] for row in emitted.sql_rows] == [1.0, 2.5, None]
    assert "score DOUBLE" in emitted.schema_text


# --- M5: large bundles upload in batches ---


def _make_bundle(tmp_path: Path, chunk_count: int, with_table: bool = False) -> Path:
    bundle = tmp_path / "bundle"
    bundle.mkdir()
    manifest = {
        "embedding_model": "test-model",
        "dimensions": 2,
        "filename": "doc.xlsx",
        "document_id": "doc-x",
        "batch_index": 0,
        "total_batches": 1,
        "reset_document": True,
        "org_id": "org",
        "job_id": "job",
        "chunk_count": chunk_count,
        "has_sql_table": with_table,
    }
    (bundle / "import.manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    write_jsonl_gz(
        bundle / "chunks.embedded.jsonl.gz",
        [
            {"id": f"c{i}", "text": f"t{i}", "embedding": [0.1, 0.2], "metadata": {}}
            for i in range(chunk_count)
        ],
    )
    if with_table:
        write_jsonl_gz(bundle / "table_rows.jsonl.gz", [{"Region": "EU", "Units": 10}])
        (bundle / "table_meta.json").write_text(
            json.dumps({"table_kind": "generic", "schema_text": "Table data ()"}),
            encoding="utf-8",
        )
    return bundle


class _FakeResponse:
    def __init__(self, status_code: int = 200, body: dict | None = None) -> None:
        self.status_code = status_code
        self.is_success = 200 <= status_code < 300
        self._body = body if body is not None else {"ok": True}
        self.text = json.dumps(self._body)

    def json(self) -> dict:
        return self._body


class _FakeClient:
    def __init__(self, posts: list, responses: list | None = None) -> None:
        self.posts = posts
        self.responses = list(responses or [])

    async def __aenter__(self) -> "_FakeClient":
        return self

    async def __aexit__(self, *args: object) -> bool:
        return False

    async def post(self, url: str, headers: dict | None = None, json: dict | None = None):
        self.posts.append({"url": url, "headers": headers, "payload": json})
        if self.responses:
            item = self.responses.pop(0)
            if isinstance(item, Exception):
                raise item
            return item
        return _FakeResponse(body={"imported": len(json["chunks"])})


def _upload_settings(**overrides) -> SimpleNamespace:
    base = dict(
        survey_org_id="org",
        userbank_api_url="http://127.0.0.1:3000",
        survey_import_secret="secret",
        upload_rsync_min_bytes=52_428_800,
        upload_batch_size=2,
        upload_http_retries=3,
    )
    base.update(overrides)
    return SimpleNamespace(**base)


def _run_upload(monkeypatch, bundle: Path, posts: list, responses=None, **settings):
    monkeypatch.setattr(pipeline, "get_settings", lambda: _upload_settings(**settings))
    monkeypatch.setattr(
        pipeline.httpx, "AsyncClient", lambda **kwargs: _FakeClient(posts, responses)
    )

    async def no_sleep(_seconds: float) -> None:
        return None

    monkeypatch.setattr(pipeline.asyncio, "sleep", no_sleep)
    return asyncio.run(upload_bundle(bundle, mode="http"))


def test_upload_splits_batches_with_manifest_fields(tmp_path: Path, monkeypatch) -> None:
    bundle = _make_bundle(tmp_path, 5)
    posts: list = []
    result = _run_upload(monkeypatch, bundle, posts)
    assert len(posts) == 3
    sizes = [len(p["payload"]["chunks"]) for p in posts]
    assert sizes == [2, 2, 1]
    for index, post in enumerate(posts):
        manifest = post["payload"]["manifest"]
        assert manifest["batch_index"] == index
        assert manifest["total_batches"] == 3
        assert manifest["reset_document"] == (index == 0)
    assert result["batches"] == 3
    assert result["result"] == {"imported": 1}


def test_upload_single_batch_keeps_reset(tmp_path: Path, monkeypatch) -> None:
    bundle = _make_bundle(tmp_path, 2)
    posts: list = []
    _run_upload(monkeypatch, bundle, posts)
    assert len(posts) == 1
    manifest = posts[0]["payload"]["manifest"]
    assert manifest["batch_index"] == 0
    assert manifest["total_batches"] == 1
    assert manifest["reset_document"] is True


def test_upload_table_rides_last_batch_only(tmp_path: Path, monkeypatch) -> None:
    bundle = _make_bundle(tmp_path, 5, with_table=True)
    posts: list = []
    _run_upload(monkeypatch, bundle, posts)
    assert len(posts) == 3
    assert "table" not in posts[0]["payload"]
    assert "table" not in posts[1]["payload"]
    assert posts[2]["payload"]["table"]["rows"][0]["Region"] == "EU"


# --- M12: 4xx fails fast, 5xx/network errors retry ---


def test_upload_4xx_fails_without_retry(tmp_path: Path, monkeypatch) -> None:
    bundle = _make_bundle(tmp_path, 2)
    posts: list = []
    with pytest.raises(RuntimeError, match="HTTP 400"):
        _run_upload(monkeypatch, bundle, posts, responses=[_FakeResponse(400, {"error": "bad"})])
    assert len(posts) == 1


def test_upload_5xx_retries_then_succeeds(tmp_path: Path, monkeypatch) -> None:
    bundle = _make_bundle(tmp_path, 2)
    posts: list = []
    result = _run_upload(
        monkeypatch,
        bundle,
        posts,
        responses=[_FakeResponse(502), _FakeResponse(200, {"ok": True})],
    )
    assert len(posts) == 2
    assert result["result"] == {"ok": True}


def test_upload_network_error_retries(tmp_path: Path, monkeypatch) -> None:
    bundle = _make_bundle(tmp_path, 2)
    posts: list = []
    result = _run_upload(
        monkeypatch,
        bundle,
        posts,
        responses=[httpx.ConnectError("boom"), _FakeResponse(200)],
    )
    assert len(posts) == 2
    assert result["batches"] == 1


def test_upload_4xx_on_later_batch_fails_fast(tmp_path: Path, monkeypatch) -> None:
    bundle = _make_bundle(tmp_path, 5)
    posts: list = []
    with pytest.raises(RuntimeError, match="HTTP 422"):
        _run_upload(
            monkeypatch,
            bundle,
            posts,
            responses=[_FakeResponse(200), _FakeResponse(422)],
        )
    assert len(posts) == 2


# --- M6: default document ids are per-file ---


def test_default_document_id_slugifies_filename() -> None:
    assert default_document_id(Path("/data/My Report (2024).xlsx")) == "my-report-2024"
    assert default_document_id(Path("/data/a.xlsx"), "Other File.xlsx") == "other-file"
    import re

    assert re.fullmatch(r"[a-z0-9_-]+", default_document_id(Path("/data/调研 交叉表.xlsx")))


def test_default_document_id_differs_per_file() -> None:
    a = default_document_id(Path("alpha.xlsx"))
    b = default_document_id(Path("beta.xlsx"))
    assert a == "alpha"
    assert b == "beta"
    assert a != b


def test_default_document_id_fallback_is_unique() -> None:
    a = default_document_id(Path("????.xlsx"))
    b = default_document_id(Path("????.xlsx"))
    assert a.startswith("doc-") and b.startswith("doc-")
    assert a != b


def test_run_pipeline_uses_filename_document_id(tmp_path: Path, monkeypatch) -> None:
    from src import jobs

    captured: dict = {}

    async def fake_export(corpus, export_dir, doc_id, filename, org_id, on_progress):
        captured["doc_id"] = doc_id
        return {"output_dir": str(export_dir), "document_id": doc_id}

    monkeypatch.setattr(jobs, "export_knowledge_bundle", fake_export)
    monkeypatch.setattr(jobs, "ensure_output_subdir", lambda name: tmp_path / name)
    monkeypatch.setattr(jobs, "file_kind", lambda path: "tabular")
    monkeypatch.setattr(
        jobs, "parse_tabular_input", lambda path, work, track: tmp_path / "corpus.json"
    )
    store = jobs.JobStore()
    result = asyncio.run(
        jobs.run_pipeline(
            store,
            "job-1",
            tmp_path / "My Report.xlsx",
            "knowledge",
            "http",
            False,
            True,
            None,
            None,
            None,
        )
    )
    assert captured["doc_id"] == "my-report"
    assert result["export"]["document_id"] == "my-report"


# --- M8: background tasks keep references and log failures ---


def test_spawn_keeps_task_reference_and_clears_on_done() -> None:
    from src.jobs import Job, JobStore

    async def scenario():
        store = JobStore()
        job = Job.new("pipeline")
        started = asyncio.Event()
        release = asyncio.Event()

        async def work():
            started.set()
            await release.wait()

        store._spawn(work(), job)
        assert len(store._tasks) == 1
        await started.wait()
        release.set()
        await asyncio.gather(*store._tasks)
        await asyncio.sleep(0)
        assert len(store._tasks) == 0
        assert job.state == "pending"

    asyncio.run(scenario())


def test_spawn_logs_unexpected_task_failure() -> None:
    from src.jobs import Job, JobStore

    async def scenario():
        store = JobStore()
        job = Job.new("upload")

        async def boom():
            raise RuntimeError("kaboom")

        store._spawn(boom(), job)
        await asyncio.gather(*store._tasks, return_exceptions=True)
        await asyncio.sleep(0)
        assert job.state == "failed"
        assert "kaboom" in (job.error or "")
        assert any("kaboom" in line for line in job.logs)
        assert len(store._tasks) == 0

    asyncio.run(scenario())


# --- M9: vision checkpoints are invalidated when the source changes ---


def _vision_png(path: Path) -> Path:
    from PIL import Image

    Image.new("RGB", (64, 48), (10, 20, 30)).save(path, "PNG")
    return path


def test_vision_checkpoint_rejects_foreign_source(tmp_path: Path) -> None:
    from src.image_ingest import (
        _load_vision_checkpoint,
        _save_vision_checkpoint,
        _source_fingerprint,
    )

    work = tmp_path / "parse"
    work.mkdir()
    src_a = tmp_path / "a.pdf"
    src_a.write_bytes(b"%PDF-1.4 a\n")
    pages = [{"page_number": 1, "title": "T", "description": "cached"}]
    _save_vision_checkpoint(work, pages, _source_fingerprint(src_a))
    assert _load_vision_checkpoint(work, _source_fingerprint(src_a))
    src_b = tmp_path / "b.pdf"
    src_b.write_bytes(b"%PDF-1.4 bbbb\n")
    assert _load_vision_checkpoint(work, _source_fingerprint(src_b)) == {}
    # Legacy checkpoints without a source fingerprint are not reused either.
    _save_vision_checkpoint(work, pages)
    assert _load_vision_checkpoint(work, _source_fingerprint(src_a)) == {}


def test_ingest_rerenders_when_source_changed(tmp_path: Path, monkeypatch) -> None:
    from src import image_ingest

    work = tmp_path / "parse"
    pages_dir = work / "pages"
    pages_dir.mkdir(parents=True)
    _vision_png(pages_dir / "page_001.png")
    old_src = tmp_path / "old.pdf"
    old_src.write_bytes(b"%PDF-1.4 old\n")
    image_ingest._save_vision_checkpoint(
        work,
        [{"page_number": 1, "title": "Old", "description": "stale description"}],
        image_ingest._source_fingerprint(old_src),
    )
    pdf = tmp_path / "new.pdf"
    pdf.write_bytes(b"%PDF-1.4 new\n")
    rendered: list[Path] = []
    vision_calls: list[int] = []

    def fake_render(pdf_path, out_dir, scale=None):
        rendered.append(out_dir)
        return [_vision_png(out_dir / "page_001.png")]

    async def fake_describe(pages):
        vision_calls.append(int(pages[0]["page_number"]))
        return ["fresh description"]

    async def fake_synth(pages):
        return {"argument": "", "outline": [], "pages": []}

    monkeypatch.setattr(image_ingest, "extract_pptx_slide_titles", lambda path: {})
    monkeypatch.setattr(image_ingest, "convert_office_to_pdf", lambda path, dest: pdf)
    monkeypatch.setattr(image_ingest, "render_pdf_pages", fake_render)
    monkeypatch.setattr(image_ingest, "rag_describe_pages", fake_describe)
    monkeypatch.setattr(image_ingest, "synthesize_deck", fake_synth)

    corpus = asyncio.run(image_ingest.ingest_image_document(pdf, work))
    data = corpus.read_text(encoding="utf-8")
    assert rendered, "stale PNGs must be re-rendered for a changed source"
    assert vision_calls == [1]
    assert "stale description" not in data
    assert "fresh description" in data
    cached = image_ingest._load_vision_checkpoint(
        work, image_ingest._source_fingerprint(pdf)
    )
    assert cached[1]["description"] == "fresh description"


# --- L1: is_number rejects underscores and European decimals ---


def test_is_number_rejects_underscores_and_european_decimals() -> None:
    assert not is_number("1_000")
    assert not is_number("1_0")
    assert not is_number("1,23")
    assert not is_number("12,34")
    assert not is_number("1,2345")
    # Legal thousands separators keep working.
    assert is_number("1,234")
    assert is_number("12,345,678")
    assert is_number("1,234.56")
    assert is_number("-1,234")


def test_european_decimal_stays_text_in_sql() -> None:
    table = TableBlock(
        sheet="Data",
        headers=["item", "price"],
        rows=[(2, ["a", "1,23"]), (3, ["b", "4,56"])],
        start_row=1,
        end_row=3,
    )
    emitted = emit_table(table, "eu.xlsx", "knowledge")
    assert [row["price"] for row in emitted.sql_rows] == ["1,23", "4,56"]
    assert "price VARCHAR" in emitted.schema_text


def test_thousands_separator_still_numeric_in_sql() -> None:
    table = TableBlock(
        sheet="Data",
        headers=["item", "amount"],
        rows=[(2, ["a", "1,234"]), (3, ["b", "12,345,678"])],
        start_row=1,
        end_row=3,
    )
    emitted = emit_table(table, "us.xlsx", "knowledge")
    assert [row["amount"] for row in emitted.sql_rows] == [1234.0, 12345678.0]
    assert "amount DOUBLE" in emitted.schema_text