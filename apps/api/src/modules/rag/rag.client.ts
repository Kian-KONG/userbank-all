import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { evidenceFromChunks } from '../chat/rag-grounding.js';

const TIMEOUT_RETRIEVE_MS = 60_000;
const TIMEOUT_READY_MS = 10_000;
const TIMEOUT_INDEX_MS = 300_000;

export type RagEvidence = 'grounded' | 'low_evidence' | 'abstain';

export interface RagChunk {
  chunkId: string;
  documentId: string;
  pageNumber: number;
  text: string;
  score: number;
  denseScore?: number;
  scoreKind?: string;
  reranked?: boolean;
  filename?: string;
  metadata?: Record<string, unknown>;
}

export interface RagCitation {
  id: string;
  title: string;
  snippet: string;
  score?: number;
}

export interface RagRetrieveInput {
  query: string;
  groupId: string;
  documentIds?: string[];
  topK?: number;
  hybridEnabled?: boolean;
  rerankEnabled?: boolean;
}

export interface RagRetrieveResult {
  chunks: RagChunk[];
  citations: RagCitation[];
  evidence: RagEvidence;
  reranked: boolean;
}

export function isRagServiceConfigured(): boolean {
  return Boolean(env.RAG_SERVICE_URL?.trim());
}

function ragBaseUrl(): string {
  const base = env.RAG_SERVICE_URL.trim().replace(/\/$/, '');
  if (!base) {
    throw new Error('RAG_SERVICE_URL is not configured');
  }
  return base;
}

function ragHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Request-Id': randomUUID(),
  };
  if (env.RAG_INTERNAL_SECRET) {
    headers['X-RAG-Secret'] = env.RAG_INTERNAL_SECRET;
  }
  return headers;
}

async function ragPost<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${ragBaseUrl()}${path}`, {
      method: 'POST',
      headers: ragHeaders(),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`RAG service HTTP ${response.status}: ${detail || response.statusText}`);
    }
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
  }
}

function parseEvidence(value: unknown): RagEvidence | null {
  if (value === 'grounded' || value === 'low_evidence' || value === 'abstain') {
    return value;
  }
  return null;
}

function mapRetrieveChunk(raw: Record<string, unknown>): RagChunk {
  const dense = raw.dense_score ?? raw.denseScore;
  return {
    chunkId: String(raw.chunk_id ?? raw.chunkId ?? ''),
    documentId: String(raw.document_id ?? raw.documentId ?? ''),
    pageNumber: Number(raw.page_number ?? raw.pageNumber ?? 0),
    text: String(raw.text ?? ''),
    score: Number(raw.score ?? 0),
    denseScore: dense == null || dense === '' ? undefined : Number(dense),
    scoreKind: raw.score_kind != null ? String(raw.score_kind) : undefined,
    reranked: Boolean(raw.reranked),
    filename: raw.filename != null ? String(raw.filename) : undefined,
    metadata: (raw.metadata as Record<string, unknown> | undefined) ?? undefined,
  };
}

export async function ragRetrieve(input: RagRetrieveInput): Promise<RagRetrieveResult> {
  const body: Record<string, unknown> = {
    query: input.query,
    group_id: input.groupId,
    top_k: input.topK,
    hybrid_enabled: input.hybridEnabled ?? true,
    rerank_enabled: input.rerankEnabled ?? true,
  };
  if (input.documentIds?.length) {
    body.filters = input.documentIds.length === 1
      ? { document_id: input.documentIds[0] }
      : { document_ids: input.documentIds };
  }

  const data = await ragPost<{
    chunks?: string[] | Array<Record<string, unknown>>;
    citations?: Array<Record<string, unknown>>;
    evidence?: string;
    reranked?: boolean;
  }>('/api/v1/retrieve', body, TIMEOUT_RETRIEVE_MS);

  const citationRows = data.citations ?? [];
  const ragChunks: RagChunk[] = citationRows.length > 0
    ? citationRows.map(mapRetrieveChunk)
    : (data.chunks ?? []).map((entry, index) => {
      if (typeof entry === 'string') {
        return {
          chunkId: '',
          documentId: '',
          pageNumber: index + 1,
          text: entry,
          score: Math.max(0.5, 1 - index * 0.05),
        };
      }
      return mapRetrieveChunk(entry);
    });

  return {
    chunks: ragChunks,
    citations: ragChunks.map((chunk) => ({
      id: chunk.documentId || chunk.chunkId,
      title: chunk.filename ?? chunk.documentId ?? chunk.chunkId,
      snippet: chunk.text.slice(0, 200),
      score: chunk.score,
    })),
    evidence: parseEvidence(data.evidence) ?? evidenceFromChunks(ragChunks),
    reranked: Boolean(data.reranked),
  };
}

export interface RagIndexBatchInput {
  groupId: string;
  documentId: string;
  filename?: string;
  chunks: Array<{
    chunk_id?: string;
    page_number: number;
    text: string;
    vector?: number[];
    metadata?: Record<string, unknown>;
  }>;
}

export async function ragIndexBatch(
  input: RagIndexBatchInput,
): Promise<{ indexed: number; chunk_ids: string[] }> {
  const data = await ragPost<{ indexed: number; chunk_ids: string[] }>(
    '/api/v1/index/batch',
    {
      group_id: input.groupId,
      document_id: input.documentId,
      filename: input.filename,
      chunks: input.chunks,
    },
    TIMEOUT_INDEX_MS,
  );
  return {
    indexed: data.indexed ?? 0,
    chunk_ids: data.chunk_ids ?? [],
  };
}

export interface RagTableQueryInput {
  groupId: string;
  query: string;
  documentId?: string;
  documentIds?: string[];
  questions?: string[];
  limit?: number;
  /** Optional table kind hint ('survey' | 'generic'); RAG infers from meta when omitted. */
  tableKind?: string;
}

export interface RagTableQueryResult {
  sql: string;
  columns: string[];
  rows: unknown[][];
  rowCount: number;
  repaired: boolean;
}

export async function ragQueryTable(
  input: RagTableQueryInput,
): Promise<RagTableQueryResult> {
  const data = await ragPost<{
    sql?: string;
    columns?: string[];
    rows?: unknown[][];
    row_count?: number;
    repaired?: boolean;
  }>(
    '/api/v1/tables/query',
    {
      group_id: input.groupId,
      query: input.query,
      document_id: input.documentId,
      document_ids: input.documentIds,
      questions: input.questions ?? [],
      limit: input.limit,
      table_kind: input.tableKind,
    },
    TIMEOUT_RETRIEVE_MS,
  );
  return {
    sql: String(data.sql ?? ''),
    columns: data.columns ?? [],
    rows: data.rows ?? [],
    rowCount: data.row_count ?? (data.rows?.length ?? 0),
    repaired: Boolean(data.repaired),
  };
}

export interface RagTableIngestExtra {
  rows: Array<Record<string, unknown>>;
  catalog?: unknown[];
  tableKind?: string;
  schemaText?: string;
}

export interface RagTableIngestInput {
  groupId: string;
  documentId: string;
  filename?: string;
  rows: Array<Record<string, unknown>>;
  catalog?: unknown[];
  tableKind?: string;
  schemaText?: string;
  /** Additional tables (e.g. extra sheets) ingested under the same document. */
  extraTables?: RagTableIngestExtra[];
}

export async function ragIngestTable(
  input: RagTableIngestInput,
): Promise<{ rowCount: number; catalogCount: number; extraRowCount: number }> {
  const data = await ragPost<{
    row_count?: number;
    catalog_count?: number;
    extra_row_count?: number;
  }>(
    '/api/v1/tables/ingest',
    {
      group_id: input.groupId,
      document_id: input.documentId,
      filename: input.filename,
      rows: input.rows,
      catalog: input.catalog ?? [],
      table_kind: input.tableKind,
      schema_text: input.schemaText,
      extra_tables: (input.extraTables ?? []).map((extra) => ({
        rows: extra.rows,
        catalog: extra.catalog ?? [],
        table_kind: extra.tableKind,
        schema_text: extra.schemaText,
      })),
    },
    TIMEOUT_INDEX_MS,
  );
  return {
    rowCount: data.row_count ?? 0,
    catalogCount: data.catalog_count ?? 0,
    extraRowCount: data.extra_row_count ?? 0,
  };
}

export async function ragDeleteDocument(
  groupId: string,
  documentId: string,
): Promise<{ deleted_count: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_READY_MS);
  try {
    const response = await fetch(
      `${ragBaseUrl()}/api/v1/index/${encodeURIComponent(groupId)}/${encodeURIComponent(documentId)}`,
      {
        method: 'DELETE',
        headers: ragHeaders(),
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`RAG delete HTTP ${response.status}: ${detail || response.statusText}`);
    }
    return await response.json() as { deleted_count: number };
  } finally {
    clearTimeout(timer);
  }
}

export async function ragDeleteTable(
  groupId: string,
  documentId: string,
): Promise<{ deleted: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_READY_MS);
  try {
    const response = await fetch(
      `${ragBaseUrl()}/api/v1/tables/${encodeURIComponent(groupId)}/${encodeURIComponent(documentId)}`,
      {
        method: 'DELETE',
        headers: ragHeaders(),
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`RAG table delete HTTP ${response.status}: ${detail || response.statusText}`);
    }
    return await response.json() as { deleted: number };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkRagReady(): Promise<{ ok: boolean; detail: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_READY_MS);
  try {
    const response = await fetch(`${ragBaseUrl()}/health/ready`, {
      headers: ragHeaders(),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text();
      return { ok: false, detail: `HTTP ${response.status}: ${detail || response.statusText}` };
    }
    const data = await response.json() as { status?: string; checks?: Record<string, string> };
    const degraded = data.status === 'degraded'
      || (data.checks != null && Object.values(data.checks).some((v) => v !== 'ok'));
    if (degraded) {
      return { ok: false, detail: JSON.stringify(data.checks ?? data) };
    }
    return { ok: true, detail: 'ok' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, detail: msg };
  } finally {
    clearTimeout(timer);
  }
}
