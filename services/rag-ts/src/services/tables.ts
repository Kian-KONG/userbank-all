import { access, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

import { DuckDBAppender, DuckDBInstance } from '@duckdb/node-api';

import type { RagConfig } from '../core/config.js';
import { BadRequestError, NotFoundError } from '../core/errors.js';
import type { TableIngestResult, TableQueryResult, TablesClient } from '../core/types.js';
import { isRecord, parseJson, postJson } from '../clients/http.js';

export const TABLE_PARQUET = 'table.parquet';
export const LEGACY_PARQUET = 'crosstab.parquet';
export const QUESTION_CATALOG = 'question_catalog.json';
export const GENERIC_PARQUET = 'generic.parquet';
export const GENERIC_CATALOG = 'generic_catalog.json';
export const META_JSON = 'meta.json';
export const DEFAULT_TABLE_LIMIT = 50;
export const MAX_TABLE_LIMIT = 200;

export const SURVEY_SCHEMA = `Table survey (
  document_id VARCHAR,
  source_file VARCHAR,
  sheet VARCHAR,
  question VARCHAR,
  option VARCHAR,
  country VARCHAR,
  cluster INTEGER,
  metric VARCHAR,
  value DOUBLE
)
HongKong and Hong Kong refer to the same market; match either with country IN ('HongKong','Hong Kong').
Country totals use cluster IS NULL (never cluster = NULL).
Percent questions must filter metric = 'pct'. Count / n / base questions use metric = 'count'.
Likert / importance batteries store the feature in question and the rating in option.
For rankings skip option IN ('Total', 'Base n') and skip country IN ('Overall') unless asked.
Report metric='pct' to humans as a percentage (value * 100, one decimal).`;

const SAFE_ID = /^[A-Za-z0-9._-]+$/;
const INTEGER_TEXT = /^[+-]?\d+$/;
const FORBIDDEN_SQL = /\b(insert|update|delete|merge|drop|alter|create|truncate|copy|attach|detach|install|load|pragma|export|import|checkpoint|vacuum|begin|commit|rollback|transaction|prepare|execute|call|secret|grant|revoke|set|reset|use)\b/i;
const UNSAFE_CALL = /\b(read_\w+|glob|file_\w*|copy_database|postgres_scan|sqlite_scan|delta_scan|parquet_scan|json_scan|csv_scan|sniff_csv|iceberg_scan|query_table)\s*\(/i;
const REPLACEMENT_SCAN = /\b(from|join)\s*'/i;
const LEADING_OK = /^\s*(with|select)\b/i;
const SQL_FENCE = /```(?:sql)?\s*([\s\S]*?)```/i;
const TOP_LEVEL_LIMIT = /\blimit\b/i;

type JsonRow = Record<string, unknown>;
type TableKind = 'survey' | 'generic';

interface TableMeta {
  filename: string | null;
  row_count: number;
  table_kind: TableKind;
  schema_text: string;
  extra_tables: Array<{
    table_kind: 'generic';
    row_count: number;
    schema_text: string;
  }>;
}

interface ExtraTableInput {
  rows?: JsonRow[];
  catalog?: JsonRow[];
  table_kind?: string | null;
  schema_text?: string | null;
}

interface IngestInput {
  groupId: string;
  documentId: string;
  rows: JsonRow[];
  catalog?: JsonRow[];
  filename?: string | null;
  tableKind?: string | null;
  schemaText?: string | null;
  extraTables?: ExtraTableInput[];
}

interface QueryInput {
  groupId: string;
  question: string;
  documentId?: string | null;
  documentIds?: string[] | null;
  questions?: string[];
  sql?: string | null;
  limit?: number | null;
  tableKind?: string | null;
}

export function normalizeTableKind(raw: string | null | undefined, fallback: TableKind = 'survey'): TableKind {
  const text = raw?.trim().toLowerCase();
  if (!text) return fallback;
  return text === 'survey' ? 'survey' : 'generic';
}

export function sqlViewName(kind: TableKind | string): 'survey' | 'data' {
  return kind === 'survey' ? 'survey' : 'data';
}

export function safeTableId(value: string, label: string): string {
  const text = value.trim();
  if (!text || !SAFE_ID.test(text) || text === '.' || text === '..' || text.includes('..')) {
    throw new BadRequestError(`invalid ${label}`);
  }
  return text;
}

function tablesRoot(config: RagConfig): string {
  return isAbsolute(config.tablesDir) ? resolve(config.tablesDir) : resolve(process.cwd(), config.tablesDir);
}

export function tableDocumentDir(config: RagConfig, groupId: string, documentId: string): string {
  const root = tablesRoot(config);
  const dest = resolve(root, safeTableId(groupId, 'group_id'), safeTableId(documentId, 'document_id'));
  const rel = relative(root, dest);
  if (!rel || rel.startsWith(`..${sep}`) || rel === '..' || isAbsolute(rel)) {
    throw new BadRequestError('invalid document path');
  }
  return dest;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

export async function tableParquetPath(
  config: RagConfig,
  groupId: string,
  documentId: string,
  kind?: string | null,
): Promise<string> {
  const dest = tableDocumentDir(config, groupId, documentId);
  const requested = kind ? normalizeTableKind(kind) : null;
  if (requested === 'generic' && await isFile(join(dest, GENERIC_PARQUET))) {
    return join(dest, GENERIC_PARQUET);
  }
  const modern = join(dest, TABLE_PARQUET);
  if (await isFile(modern)) return modern;
  const legacy = join(dest, LEGACY_PARQUET);
  if (await isFile(legacy)) return legacy;
  return modern;
}

export async function tableCatalogPath(
  config: RagConfig,
  groupId: string,
  documentId: string,
  kind?: string | null,
): Promise<string> {
  const dest = tableDocumentDir(config, groupId, documentId);
  if (normalizeTableKind(kind, 'survey') === 'generic') {
    const generic = join(dest, GENERIC_CATALOG);
    if (await isFile(generic)) return generic;
  }
  return join(dest, QUESTION_CATALOG);
}

export async function listTableDocuments(config: RagConfig, groupId: string): Promise<string[]> {
  const root = tablesRoot(config);
  const groupDir = join(root, safeTableId(groupId, 'group_id'));
  if (!(await isDirectory(groupDir))) return [];
  const { readdir } = await import('node:fs/promises');
  const entries = await readdir(groupDir, { withFileTypes: true });
  const docs: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const dir = join(groupDir, entry.name);
    if (await isFile(join(dir, TABLE_PARQUET)) || await isFile(join(dir, LEGACY_PARQUET))) {
      docs.push(entry.name);
    }
  }
  return docs;
}

function parseCluster(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const text = String(value).trim();
  const parsed = INTEGER_TEXT.test(text) ? Number(text) : Number.NaN;
  if (!Number.isSafeInteger(parsed)) throw new BadRequestError(`invalid cluster value: ${JSON.stringify(value)}`);
  return parsed;
}

function normalizeSurveyRow(row: JsonRow, documentId: string, filename: string | null): JsonRow {
  const metric = String(row.metric ?? '').trim().toLowerCase();
  return {
    document_id: String(row.document_id || documentId),
    source_file: String(row.source_file || filename || ''),
    sheet: String(row.sheet ?? ''),
    question: String(row.question ?? ''),
    option: String(row.option ?? ''),
    country: String(row.country ?? ''),
    cluster: parseCluster(row.cluster),
    metric: metric.includes('pct') || metric.includes('percent') ? 'pct' : 'count',
    value: Number.isFinite(Number(row.value)) ? Number(row.value) : null,
  };
}

function normalizeGenericRow(row: JsonRow, documentId: string, filename: string | null): JsonRow {
  const output: JsonRow = {
    document_id: String(row.document_id || documentId),
    source_file: String(row.source_file || filename || ''),
    sheet: String(row.sheet ?? ''),
  };
  if (row.excel_row !== null && row.excel_row !== undefined && String(row.excel_row).trim() !== '') {
    const text = String(row.excel_row).trim();
    const parsed = INTEGER_TEXT.test(text) ? Number(text) : Number.NaN;
    output.excel_row = Number.isSafeInteger(parsed) ? parsed : null;
  } else {
    output.excel_row = null;
  }
  for (const [key, value] of Object.entries(row)) {
    if (!['document_id', 'source_file', 'sheet', 'excel_row'].includes(key)) output[key] = value;
  }
  return output;
}

function genericSchemaFromRows(rows: JsonRow[]): string {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key);
        keys.push(key);
      }
    }
  }
  return `Table data (\n${keys.map((key) => `  ${key} VARCHAR,`).join('\n')}\n)\nThe DuckDB view is named data. Use only these columns; do not invent names.`;
}

function quoteSqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

type ParquetColumnType = 'BOOLEAN' | 'BIGINT' | 'DOUBLE' | 'VARCHAR';

interface ParquetColumn {
  name: string;
  type: ParquetColumnType;
}

const SURVEY_PARQUET_COLUMNS: ParquetColumn[] = [
  { name: 'document_id', type: 'VARCHAR' },
  { name: 'source_file', type: 'VARCHAR' },
  { name: 'sheet', type: 'VARCHAR' },
  { name: 'question', type: 'VARCHAR' },
  { name: 'option', type: 'VARCHAR' },
  { name: 'country', type: 'VARCHAR' },
  { name: 'cluster', type: 'BIGINT' },
  { name: 'metric', type: 'VARCHAR' },
  { name: 'value', type: 'DOUBLE' },
];

function inferParquetColumns(rows: JsonRow[]): ParquetColumn[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    for (const name of Object.keys(row)) {
      if (!seen.has(name)) {
        seen.add(name);
        names.push(name);
      }
    }
  }
  return names.map((name) => {
    const values = rows.map((row) => row[name]).filter((value) => value !== null && value !== undefined);
    let type: ParquetColumnType = 'VARCHAR';
    if (values.length && values.every((value) => typeof value === 'boolean')) {
      type = 'BOOLEAN';
    } else if (values.length && values.every((value) => typeof value === 'number' && Number.isFinite(value))) {
      type = values.every((value) => Number.isSafeInteger(value)) ? 'BIGINT' : 'DOUBLE';
    }
    return { name, type };
  });
}

function quoteSqlIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function appendParquetValue(
  appender: DuckDBAppender,
  type: ParquetColumnType,
  value: unknown,
): void {
  if (value === null || value === undefined) {
    appender.appendNull();
    return;
  }
  if (type === 'BOOLEAN') {
    appender.appendBoolean(Boolean(value));
    return;
  }
  if (type === 'BIGINT') {
    appender.appendBigInt(BigInt(value as number));
    return;
  }
  if (type === 'DOUBLE') {
    appender.appendDouble(Number(value));
    return;
  }
  appender.appendVarchar(typeof value === 'string' ? value : JSON.stringify(value));
}

async function writeParquet(path: string, rows: JsonRow[], tableKind: TableKind): Promise<void> {
  const columns = tableKind === 'survey' ? SURVEY_PARQUET_COLUMNS : inferParquetColumns(rows);
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  try {
    const definitions = columns
      .map((column) => `${quoteSqlIdentifier(column.name)} ${column.type}`)
      .join(', ');
    await connection.runAndReadAll(`CREATE TABLE ingest_data (${definitions})`);
    const appender = await connection.createAppender('ingest_data');
    try {
      for (const row of rows) {
        for (const column of columns) appendParquetValue(appender, column.type, row[column.name]);
        appender.endRow();
      }
      appender.flushSync();
    } finally {
      appender.closeSync();
    }
    await connection.runAndReadAll(`COPY ingest_data TO ${quoteSqlString(path)} (FORMAT PARQUET)`);
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}

async function ingestExtraTables(
  staging: string,
  extras: ExtraTableInput[] | undefined,
  documentId: string,
  filename: string | null,
  primaryKind: TableKind,
): Promise<{ extra_meta: TableMeta['extra_tables']; count: number }> {
  const mergedRows: JsonRow[] = [];
  const mergedCatalog: JsonRow[] = [];
  const schemas: string[] = [];
  for (const extra of extras ?? []) {
    const rawRows = extra.rows ?? [];
    if (!rawRows.length) continue;
    const kind = normalizeTableKind(extra.table_kind, 'generic');
    if (kind === primaryKind || kind !== 'generic') continue;
    mergedRows.push(...rawRows.map((row) => normalizeGenericRow(row, documentId, filename)));
    mergedCatalog.push(...(extra.catalog ?? []));
    const schema = extra.schema_text?.trim();
    if (schema) schemas.push(schema);
  }
  if (!mergedRows.length) {
    await rm(join(staging, GENERIC_PARQUET), { force: true });
    await rm(join(staging, GENERIC_CATALOG), { force: true });
    return { extra_meta: [], count: 0 };
  }
  const schemaText = schemas.length === 1 ? schemas[0]! : genericSchemaFromRows(mergedRows);
  await writeParquet(join(staging, GENERIC_PARQUET), mergedRows, 'generic');
  await writeFile(join(staging, GENERIC_CATALOG), `${JSON.stringify(mergedCatalog, null, 2)}\n`, 'utf8');
  return {
    extra_meta: [{ table_kind: 'generic', row_count: mergedRows.length, schema_text: schemaText }],
    count: mergedRows.length,
  };
}

export async function ingestTable(config: RagConfig, input: IngestInput): Promise<TableIngestResult> {
  if (!input.rows.length) throw new BadRequestError('rows is required');
  const kind = normalizeTableKind(input.tableKind);
  const dest = tableDocumentDir(config, input.groupId, input.documentId);
  const parent = dirname(dest);
  await mkdir(parent, { recursive: true });
  const rows = kind === 'survey'
    ? input.rows.map((row) => normalizeSurveyRow(row, input.documentId, input.filename ?? null))
    : input.rows.map((row) => normalizeGenericRow(row, input.documentId, input.filename ?? null));
  const schemaText = input.schemaText?.trim() || (kind === 'survey' ? SURVEY_SCHEMA : genericSchemaFromRows(rows));
  const staging = await mkdtemp(join(parent, '.tmp-'));
  let backupParent: string | null = null;
  try {
    await writeParquet(join(staging, TABLE_PARQUET), rows, kind);
    await writeFile(join(staging, QUESTION_CATALOG), `${JSON.stringify(input.catalog ?? [], null, 2)}\n`, 'utf8');
    const extras = await ingestExtraTables(staging, input.extraTables, input.documentId, input.filename ?? null, kind);
    const meta: TableMeta = {
      filename: input.filename ?? null,
      row_count: rows.length,
      table_kind: kind,
      schema_text: schemaText,
      extra_tables: extras.extra_meta,
    };
    await writeFile(join(staging, META_JSON), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    if (await isDirectory(dest)) {
      backupParent = await mkdtemp(join(parent, '.bak-'));
      const backup = join(backupParent, 'prev');
      await rename(dest, backup);
    }
    try {
      await rename(staging, dest);
    } catch (error) {
      if (backupParent) await rename(join(backupParent, 'prev'), dest);
      throw error;
    }
    if (backupParent) await rm(backupParent, { recursive: true, force: true });
    return { row_count: rows.length, catalog_count: input.catalog?.length ?? 0, extra_row_count: extras.count };
  } finally {
    await rm(staging, { recursive: true, force: true });
    if (backupParent) await rm(backupParent, { recursive: true, force: true });
  }
}

export async function deleteTable(config: RagConfig, groupId: string, documentId: string): Promise<number> {
  const dest = tableDocumentDir(config, groupId, documentId);
  if (!(await isDirectory(dest))) return 0;
  await rm(dest, { recursive: true, force: true });
  return 1;
}

export function extractSql(text: string): string {
  let statement = text.trim();
  const fenced = SQL_FENCE.exec(statement);
  if (fenced?.[1]) statement = fenced[1].trim();
  statement = statement.trim().replace(/;+$/u, '').trim();
  return statement;
}

export function validateSql(sql: string, limit: number): string {
  const statement = extractSql(sql);
  if (!statement) throw new BadRequestError('empty SQL');
  if (statement.includes(';')) throw new BadRequestError('multiple SQL statements are not allowed');
  if (!LEADING_OK.test(statement)) throw new BadRequestError('only SELECT / WITH queries are allowed');
  if (FORBIDDEN_SQL.test(statement) || UNSAFE_CALL.test(statement) || REPLACEMENT_SCAN.test(statement)) {
    throw new BadRequestError('SQL contains a disallowed statement');
  }
  return TOP_LEVEL_LIMIT.test(statement)
    ? statement
    : `SELECT * FROM (${statement}) AS limited_rows LIMIT ${Math.trunc(limit)}`;
}

async function loadMeta(config: RagConfig, groupId: string, documentId: string): Promise<TableMeta> {
  const path = join(tableDocumentDir(config, groupId, documentId), META_JSON);
  try {
    const parsed = parseJson(await readFile(path, 'utf8'));
    if (!isRecord(parsed)) throw new Error('invalid meta');
    const kind = normalizeTableKind(typeof parsed.table_kind === 'string' ? parsed.table_kind : null, 'survey');
    const extraTables = Array.isArray(parsed.extra_tables)
      ? parsed.extra_tables.filter(isRecord).map((entry) => ({
        table_kind: 'generic' as const,
        row_count: Number(entry.row_count ?? 0),
        schema_text: String(entry.schema_text ?? ''),
      }))
      : [];
    return {
      filename: typeof parsed.filename === 'string' ? parsed.filename : null,
      row_count: Number(parsed.row_count ?? 0),
      table_kind: kind,
      schema_text: String(parsed.schema_text ?? '').trim() || (kind === 'survey' ? SURVEY_SCHEMA : ''),
      extra_tables: extraTables,
    };
  } catch {
    return { filename: null, row_count: 0, table_kind: 'survey', schema_text: SURVEY_SCHEMA, extra_tables: [] };
  }
}

function documentHasKind(meta: TableMeta, kind: TableKind): boolean {
  return meta.table_kind === kind || meta.extra_tables.some((entry) => entry.table_kind === kind);
}

function schemaForKind(meta: TableMeta, kind: TableKind): string | null {
  if (meta.table_kind === kind) return meta.schema_text.trim() || null;
  const extra = meta.extra_tables.find((entry) => entry.table_kind === kind);
  return extra?.schema_text.trim() || null;
}

async function loadCatalogs(
  config: RagConfig,
  groupId: string,
  documentIds: string[],
  kind: TableKind,
): Promise<JsonRow[]> {
  const entries: JsonRow[] = [];
  for (const documentId of documentIds) {
    try {
      const parsed = parseJson(await readFile(await tableCatalogPath(config, groupId, documentId, kind), 'utf8'));
      if (Array.isArray(parsed)) entries.push(...parsed.filter(isRecord));
    } catch {
      // A corrupt or absent catalog is advisory only; skip it.
    }
  }
  return entries;
}

function schemaPrompt(
  catalog: JsonRow[],
  questions: string[],
  kind: TableKind,
  schemaText: string | null,
): string {
  const constraints = questions.map((entry) => entry.trim()).filter(Boolean);
  if (kind === 'generic') {
    const parts = [schemaText?.trim() || 'Table data with inferred spreadsheet columns. The view is named data.'];
    for (const entry of catalog.slice(0, 12)) {
      const columns = entry.sql_columns ?? entry.columns;
      if (!Array.isArray(columns) || !columns.length) continue;
      const sheet = entry.sheet;
      parts.push(`${sheet ? `Sheet ${String(sheet)}: ` : ''}${columns.map(String).join(', ')}`);
    }
    if (constraints.length) {
      parts.push(`Retrieved catalog hints (copy matching strings exactly in WHERE):\n${constraints.slice(0, 12).map((entry) => `- ${entry}`).join('\n')}`);
    }
    return parts.join('\n');
  }
  const countries = new Set<string>();
  const preview: string[] = [];
  for (const entry of catalog) {
    if (Array.isArray(entry.countries)) {
      for (const country of entry.countries) if (country) countries.add(String(country));
    }
    const question = String(entry.question ?? '').trim();
    if (question) preview.push(question);
  }
  const parts = [schemaText?.trim() || SURVEY_SCHEMA];
  if (countries.size) parts.push(`Known countries: ${[...countries].sort().join(', ')}`);
  if (constraints.length) {
    parts.push(`Retrieved catalog hints (use only if they match the user question; copy matching strings exactly in WHERE):\n${constraints.slice(0, 12).map((entry) => `- ${entry}`).join('\n')}`);
  } else if (preview.length) {
    parts.push(`Sample questions:\n${preview.slice(0, 40).map((entry) => `- ${entry}`).join('\n')}`);
  }
  return parts.join('\n');
}

function redactUpstreamText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim()
    .replace(/bearer\s+[\w.~+\/-]+/giu, 'Bearer [redacted]')
    .replace(/\b(?:sk|api|key)-[A-Za-z0-9_-]{8,}\b/gu, '[redacted]')
    .replace(/((?:api[_-]?key|token|secret|authorization)["']?\s*[:=]\s*["']?)[^\s"',}]+/giu, '$1[redacted]');
}

export async function generateTableSql(
  config: RagConfig,
  input: {
    question: string;
    catalog: JsonRow[];
    questions: string[];
    error?: string | null;
    previousSql?: string | null;
    tableKind: TableKind;
    schemaText: string | null;
  },
): Promise<string> {
  if (!config.llmApiKey.trim()) throw new BadRequestError('LLM_API_KEY is required to generate table SQL');
  const view = sqlViewName(input.tableKind);
  const schema = schemaPrompt(input.catalog, input.questions, input.tableKind, input.schemaText);
  let user = `Write one DuckDB SQL query against table ${view} that answers the question.\nReturn only SQL.\n\n${schema}\n\nQuestion: ${input.question.trim()}`;
  if (input.error && input.previousSql) {
    user += `\n\nThe previous SQL failed:\n${input.previousSql}\nError: ${input.error}\nRewrite a valid query.`;
  }
  const response = await postJson(
    config.llmApiUrl,
    { Authorization: `Bearer ${config.llmApiKey}` },
    {
      model: config.llmSqlModel || config.llmModel,
      messages: [
        { role: 'system', content: `You are a careful DuckDB SQL generator. Use only the ${view} table. Never write DDL or multiple statements.` },
        { role: 'user', content: user },
      ],
      temperature: 0,
      max_tokens: 800,
    },
    Math.max(15_000, config.tableQueryTimeoutMs),
  );
  if (!response.ok) {
    const hint = redactUpstreamText(response.text).slice(0, 200) || response.statusText;
    throw new BadRequestError(`SQL LLM HTTP ${response.status}: ${hint}`);
  }
  const data = parseJson(response.text);
  const choices = isRecord(data) && Array.isArray(data.choices) ? data.choices : [];
  const first = choices[0];
  const message = isRecord(first) && isRecord(first.message) ? first.message : null;
  if (!message || typeof message.content !== 'string') throw new BadRequestError('SQL LLM returned no content');
  return extractSql(message.content);
}

function normalizeJsonValue(value: unknown): unknown {
  if (typeof value === 'bigint') {
    const numberValue = Number(value);
    return Number.isSafeInteger(numberValue) ? numberValue : value.toString();
  }
  if (Array.isArray(value)) return value.map(normalizeJsonValue);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, normalizeJsonValue(entry)]));
  }
  return value;
}

export async function executeTableSql(
  config: RagConfig,
  input: {
    groupId: string;
    documentIds: string[];
    sql: string;
    limit: number;
    tableKind: TableKind;
  },
): Promise<{ columns: string[]; rows: unknown[][] }> {
  const paths: string[] = [];
  for (const documentId of input.documentIds) {
    const path = await tableParquetPath(config, input.groupId, documentId, input.tableKind);
    if (!(await isFile(path))) throw new NotFoundError('table not found for the retrieved document');
    paths.push(path);
  }
  const statement = validateSql(input.sql, input.limit);
  const view = sqlViewName(input.tableKind);
  const quotedPaths = paths.map(quoteSqlString).join(', ');
  const instance = await DuckDBInstance.create(':memory:');
  const connection = await instance.connect();
  let interrupted = false;
  try {
    await connection.runAndReadAll(
      `CREATE TABLE "${view}" AS SELECT * FROM read_parquet([${quotedPaths}], union_by_name=true)`,
    );
    await connection.runAndReadAll('SET enable_external_access=false; SET autoload_known_extensions=false; SET autoinstall_known_extensions=false;');
    const query = connection.runAndReadAll(statement);
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        interrupted = true;
        connection.interrupt();
        reject(new BadRequestError('table SQL timed out'));
      }, config.tableQueryTimeoutMs);
    });
    try {
      const reader = await Promise.race([query, timeout]);
      return {
        columns: reader.columnNames(),
        rows: normalizeJsonValue(reader.getRowsJS()) as unknown[][],
      };
    } catch (error) {
      if (interrupted) await query.catch(() => undefined);
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } finally {
    connection.closeSync();
    instance.closeSync();
  }
}

export async function resolveTableDocumentIds(
  config: RagConfig,
  groupId: string,
  documentId?: string | null,
  documentIds?: string[] | null,
): Promise<string[]> {
  if (documentIds?.length) return documentIds.map((entry) => safeTableId(entry, 'document_id'));
  if (documentId) return [safeTableId(documentId, 'document_id')];
  const documents = await listTableDocuments(config, groupId);
  if (!documents.length) throw new NotFoundError('no table for this organization');
  return documents;
}

export async function queryTable(config: RagConfig, input: QueryInput): Promise<TableQueryResult> {
  let documents = await resolveTableDocumentIds(config, input.groupId, input.documentId, input.documentIds);
  const limit = Math.min(Math.max(1, input.limit ?? config.tableQueryLimit), MAX_TABLE_LIMIT);
  const requestedKind = input.tableKind ? normalizeTableKind(input.tableKind, 'generic') : null;
  const firstMeta = await loadMeta(config, input.groupId, documents[0]!);
  const effectiveKind = requestedKind ?? firstMeta.table_kind;
  const matching: string[] = [];
  for (const documentId of documents) {
    if (documentHasKind(await loadMeta(config, input.groupId, documentId), effectiveKind)) matching.push(documentId);
  }
  if (matching.length) documents = matching;
  else if (requestedKind) throw new NotFoundError('table not found for the retrieved document');

  const schemaText = schemaForKind(await loadMeta(config, input.groupId, documents[0]!), effectiveKind);
  const catalog = await loadCatalogs(config, input.groupId, documents, effectiveKind);
  let repaired = false;
  let statement = input.sql?.trim() ?? '';
  const suppliedSql = Boolean(statement);
  if (!statement) {
    statement = await generateTableSql(config, {
      question: input.question,
      catalog,
      questions: input.questions ?? [],
      tableKind: effectiveKind,
      schemaText,
    });
  }
  let executed = validateSql(statement, limit);
  try {
    const result = await executeTableSql(config, {
      groupId: input.groupId,
      documentIds: documents,
      sql: executed,
      limit,
      tableKind: effectiveKind,
    });
    return { sql: executed, columns: result.columns, rows: result.rows, row_count: result.rows.length, repaired: false, error: null };
  } catch (error) {
    if (suppliedSql) throw new BadRequestError(error instanceof Error ? error.message : String(error));
    repaired = true;
    const previousSql = executed;
    const failure = error instanceof Error ? error.message : String(error);
    statement = await generateTableSql(config, {
      question: input.question,
      catalog,
      questions: input.questions ?? [],
      error: failure,
      previousSql,
      tableKind: effectiveKind,
      schemaText,
    });
    executed = validateSql(statement, limit);
    const result = await executeTableSql(config, {
      groupId: input.groupId,
      documentIds: documents,
      sql: executed,
      limit,
      tableKind: effectiveKind,
    });
    return { sql: executed, columns: result.columns, rows: result.rows, row_count: result.rows.length, repaired, error: null };
  }
}

export class TablesService implements TablesClient {
  constructor(private readonly config: RagConfig) {}

  ingest(input: {
    groupId: string;
    documentId: string;
    rows: JsonRow[];
    catalog?: JsonRow[];
    filename?: string | null;
    tableKind?: string | null;
    schemaText?: string | null;
    extraTables?: ExtraTableInput[];
  }): Promise<TableIngestResult> {
    return ingestTable(this.config, input);
  }

  query(input: QueryInput): Promise<TableQueryResult> {
    return queryTable(this.config, input);
  }

  delete(groupId: string, documentId: string): Promise<number> {
    return deleteTable(this.config, groupId, documentId);
  }
}
