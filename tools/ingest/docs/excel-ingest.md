# userbank-local Excel 处理流程说明

本文说明 `.xlsx` / `.xlsm` 在 userbank-local 中从上传到向量化、结构化表入库的完整路径。实现代码主要在 `src/excel_ingest.py` 与 `src/excel/` 目录。

## 1. 在整体 ingest 中的位置

userbank-local 的职责是 **parse → embed（经 userbank-rag）→ upload（import-vectors）**，本机不加载 embedding 模型。

Excel **不走** MinerU / LibreOffice / PDF 路径；仅按后缀路由为 `tabular`：

- 路由：[`src/routing.py`](../src/routing.py) — `.xlsx` / `.xlsm` → `file_kind == "tabular"`
- 管线入口：[`src/jobs.py`](../src/jobs.py) 中 `run_pipeline` 在 `kind == "tabular"` 时调用 `parse_tabular_input`
- 与生产对比：[`local-vs-prod-ingest.md`](local-vs-prod-ingest.md)

```mermaid
flowchart LR
  UI[React_web_5174] --> API[FastAPI_8780]
  API --> Jobs[jobs.run_pipeline]
  Jobs --> Parse[parse_tabular_input]
  Parse --> Corpus[doc_corpus.json]
  Corpus --> Export[export_knowledge_bundle]
  Export --> RAG[userbank-rag_embeddings]
  Export --> TableIngest[rag_tables_ingest]
  Export --> Bundle[bundle_dir]
  Bundle --> Upload[userbank-api_import-vectors]
```

### 触发方式

| 方式 | 入口 | track 参数 |
|------|------|------------|
| Web 全链路 | `POST /jobs/pipeline`（[`src/api.py`](../src/api.py)） | 表单 `track`：`knowledge` / `survey` |
| CLI 仅解析 | `python -m src.main parse file.xlsx` | 固定 `knowledge`（CLI 未暴露 track） |
| CLI 分步 | `parse` → `export` → `upload` | 同左 |

**Knowledge / Survey 切换不改变 Excel 解析器**；`track` 主要影响行级 chunk 是否提取 `persona` / `persona_id` 元数据（见 [`src/excel/layout.py`](../src/excel/layout.py) 中 `_row_chunks`），以及 Web UI 允许的文件类型组合。

---

## 2. 解析入口：`parse_tabular_input`

文件：[`src/excel_ingest.py`](../src/excel_ingest.py)

### 输入类型

- `.xlsx` / `.xlsm` → `parse_excel_workbook_result`
- `.jsonl` / `.jsonl.gz` → 直接读行变成 chunks（Survey 轨可跳过 Excel，只带 text/metadata）

### 输出（parse 工作目录，通常 `work/parse/`）

| 文件 | 何时生成 | 用途 |
|------|----------|------|
| `doc_corpus.json` | 始终 | `source_type: "excel"` + `chunks[]`，供 flatten/embed |
| `table_rows.jsonl.gz` | 存在 SQL 行长表时 | DuckDB / RAG 结构化表数据 |
| `question_catalog.json` | 有 SQL 行长表时（survey 或 generic） | survey：问题目录（选项 / 国家 / cluster）；generic：sheet 级列目录（列名 / SQL 列名 / 行数） |
| `table_meta.json` | 有行长表时 | `table_kind`、`schema_text`、`extra_tables` |
| `generic_rows.jsonl.gz` 等 | 同一工作簿 **同时** 有 survey 交叉表 + generic 表时 | 第二张逻辑表（见下文合并逻辑） |

若 `chunks` 为空则直接 `RuntimeError`。

---

## 3. 阶段 A：工作簿 → 中间表示（IR）

模块：[`src/excel/ir.py`](../src/excel/ir.py) + [`src/excel/cells.py`](../src/excel/cells.py)

1. **openpyxl** `load_workbook(..., data_only=True)` 读公式缓存值。
2. **`sheet_grid`**：整表拉成二维 grid；**合并单元格**把左上角值铺到合并区域。
3. **`tables_from_grid`**：按**空行**切分 sheet 内多个逻辑表块：
   - 跳过顶部空行
   - `skip_title_rows`：单行标题 + 下一行像表头 → 跳过标题行
   - `header_band_end`：连续多行「像表头、非 mostly_numeric」组成表头带（最多 4 行）
   - `join_headers`：多行表头按列用 ` / ` 拼接
   - 数据区到下一个空行；产出 `TableBlock`（sheet、headers、rows 带 **Excel 行号**、header_rows）

一个 sheet 可产出 **多个** `TableBlock`（中间用空行分隔）。

---

## 4. 阶段 B：表块分类与发射（Adapter 竞赛）

模块：[`src/excel/layout.py`](../src/excel/layout.py)

对每个 `TableBlock` 调用 `emit_table`：

1. `select_adapter`：对所有 `ADAPTERS` 算 `score`，取最高分。
2. 可选 **`maybe_column_map`**：若 `EXCEL_LLM_COLUMNS=true` 且有 `LLM_API_KEY`，对 `data_table` / `matrix_questionnaire` 调 LLM 给列打人类可读 label（失败则打印并跳过）。
3. `adapter.emit` → `LayoutEmit`（chunks、sql_rows、catalog、schema_text、table_kind）。

### Adapter 优先级（score 高者胜）

| Adapter | kind | 典型识别条件 | chunk_type / 行为 |
|---------|------|----------------|-------------------|
| **NotesAdapter** | notes | 几乎单列/空表 | `excel_notes` |
| **SurveyCrosstabAdapter** | crosstab | 表头含多个 `* cluster *`，或首行是 1..N 循环 cluster id | `excel_crosstab`；**跳过** sheet 名匹配 `heat map` 的重复表 |
| **CodebookAdapter** | codebook | 表头命中 variable/code/label 别名（中英） | `excel_codebook` + generic SQL |
| **KvFormAdapter** | kv_form | 两列 + 左/右别名或「短唯一键」 | `excel_kv` + generic SQL |
| **MatrixAdapter** | matrix_questionnaire | 首列长文本题项 + 选项低基数 | `excel_question` 行 chunk + generic SQL |
| **GenericTidyAdapter** | data_table | 默认规整表 | `excel_row` 每行一条 + generic SQL |
| **StructureChunkAdapter** | data_table | `is_messy`（列多且填充率低） | `excel_row_group` 每 20 行一组（无 SQL） |

**Generic 表**在 emit 时还会附加 **`excel_schema`** chunk（列预览 + DuckDB `data` 视图说明），并由 `_generic_sql` 生成：

- `sql_rows`：每行 `{source_file, sheet, excel_row, col_*...}`，数字转 float
- `schema_text`：给 Agent / SQL 用的列清单
- `catalog`：sheet 级列名与行数

别名配置：[`src/excel/aliases.py`](../src/excel/aliases.py)

---

## 5. 阶段 C：调研交叉表（Survey Crosstab）专用路径

模块：[`src/excel/survey.py`](../src/excel/survey.py)

当表被分为 crosstab 时：

1. **`materialize_crosstab_table`**：若原始表头是「国家行 + cluster 数字行」，重建成逻辑列：`question`, `option`, `metric`, `Overall`, `{Country} cluster {n}`, …
2. **`crosstab_records`**：按行解析 question/option/metric，收集各市场度量列；过滤占位符、`Hidden for country`、全零行。
3. **检索 chunks**：`crosstab_chunks_from_records` — 常把相邻 **Value + Percent** 两行合并成一段自然语言（`excel_crosstab`）。
4. **SQL 长表**：`unpivot_crosstab_records` → 行字段 `question, option, country, cluster, metric (count|pct), value`。
5. **工作簿级汇总**（在 `parse_excel_workbook_result`）：
   - `build_question_catalog` + `catalog_chunks` → 每个问题一个 **`excel_catalog`** chunk（指导如何用 SQL 查 count/pct）。
   - `table_kind: "survey"`，`schema_text` 来自 `survey_schema_text`（含 cluster NULL 表示国家合计等规则）。

**混合工作簿**：若同一文件既有 survey 交叉表又有 generic 表，survey 行进主 `table_rows.jsonl.gz`，generic 行放进 `extra_tables` → 写出 `generic_rows.jsonl.gz` + `generic_catalog.json`，并在 `table_meta.extra_tables` 里登记。

---

## 6. 阶段 D：Corpus → 向量 Bundle

1. **`flatten_excel`**（[`src/flatten.py`](../src/flatten.py)）：每个 chunk 的 `text` 一条 embedding 点；id 前缀 `{document_id}:`。
2. **`export_knowledge_bundle`**（[`src/pipeline.py`](../src/pipeline.py)）：
   - 批量调用 `rag_embed`（userbank-rag `/embeddings`，模型与生产一致 Q8_0）
   - 写出 `chunks.embedded.jsonl.gz`、`import.manifest.json`（`has_sql_table` 标志）
   - 若 parse 目录有 `table_rows.jsonl.gz`：复制/盖章 `document_id`，并 **`rag_ingest_table`** → RAG `POST /api/v1/tables/ingest`（失败仅打印 skip，不阻断 export）
3. **`upload_bundle`**：HTTP POST 到 userbank-api `import-vectors`，body 含 manifest、embedded chunks，若有表则带 `table`（rows + catalog + schema + extra_tables）。

Job 进度：`phase` 为 `parse` → `embed` → `upload`（Excel 无 `vision` 阶段）。

---

## 7. 数据流总览（仅 Excel）

```mermaid
flowchart TB
  XLSX[xlsx_xlsm] --> WB[openpyxl_data_only]
  WB --> Grid[sheet_grid_merged_cells]
  Grid --> Blocks[tables_from_grid_TableBlocks]
  Blocks --> Emit[emit_table_adapter_winner]
  Emit --> Chunks[doc_corpus_chunks]
  Emit --> SQL[sql_rows_optional]
  SQL --> SurveyPath{survey_crosstab?}
  SurveyPath -->|yes| Catalog[question_catalog_and_excel_catalog_chunks]
  SurveyPath -->|generic| GenCatalog[generic_catalog_schema]
  Chunks --> Flat[flatten_excel]
  Flat --> Emb[rag_embed]
  SQL --> Sidecar[table_rows.jsonl.gz_table_meta]
  Sidecar --> RagTable[rag_ingest_table]
  Emb --> Upload[api_import_vectors]
  Sidecar --> Upload
```

---

## 8. 配置与环境

见 [`.env.example`](../.env.example) 相关项：

- **`RAG_SERVICE_URL`**：embed + 表 ingest +（与 Excel 无关的）PPT vision
- **`EXCEL_LLM_COLUMNS`**：可选列语义映射（默认 `false`）
- **`SURVEY_IMPORT_SECRET` / `USERBANK_API_URL` / `SURVEY_ORG_ID`**：上传 bundle
- 依赖：**openpyxl**（必需）；无 Excel 转 PDF 步骤

---

## 9. 如何验证行为

自动化用例集中在 [`tests/test_excel_ingest.py`](../tests/test_excel_ingest.py)：命名表头、交叉表、Heat Map 跳过、混合 survey+generic、codebook/kv/schema chunk 等。

本地快速跑解析：

```bash
cd userbank-local
.venv/bin/python -m src.main parse ./your.xlsx --out ./output/parse
# 查看 output/parse/doc_corpus.json 与可选 table_rows.jsonl.gz
```
