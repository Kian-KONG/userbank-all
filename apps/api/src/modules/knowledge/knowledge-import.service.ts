import type { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { assertSafeStorageSegment, uploadChunkText } from './indexer/oss-storage.js';
import { ragDeleteDocument, ragDeleteTable, ragIndexBatch, ragIngestTable } from '../rag/rag.client.js';

export interface PreembeddedKnowledgeChunkInput {
  id?: string;
  text: string;
  embedding: number[];
  metadata?: Record<string, unknown>;
}

export interface ImportKnowledgeVectorsManifest {
  embedding_model: string;
  dimensions: number;
  filename: string;
  document_id?: string;
  batch_index?: number;
  total_batches?: number;
  reset_document?: boolean;
  has_sql_table?: boolean;
  corpus?: Record<string, unknown>;
  corpus_oss_key?: string;
}

export interface ImportSurveyTableInput {
  rows: Array<Record<string, unknown>>;
  catalog?: unknown[];
  table_kind?: string;
  schema_text?: string;
  /** Additional tables (e.g. extra sheets) ingested under the same document. */
  extra_tables?: Array<{
    rows: Array<Record<string, unknown>>;
    catalog?: unknown[];
    table_kind?: string;
    schema_text?: string;
  }>;
}

function validateImportManifest(manifest: ImportKnowledgeVectorsManifest): void {
  if (manifest.embedding_model !== env.EMBEDDING_MODEL) {
    throw new Error(
      `embedding_model mismatch: expected ${env.EMBEDDING_MODEL}, got ${manifest.embedding_model}`,
    );
  }
  if (manifest.dimensions !== env.VECTOR_STORE_DIMENSION) {
    throw new Error(
      `dimensions mismatch: expected ${env.VECTOR_STORE_DIMENSION}, got ${manifest.dimensions}`,
    );
  }
  if (!manifest.filename?.trim()) {
    throw new Error('filename is required');
  }
}

async function ensureKnowledgeDocument(
  pool: Pool,
  orgId: string,
  manifest: ImportKnowledgeVectorsManifest,
  reset: boolean,
): Promise<{ documentId: string; pageOffset: number }> {
  const documentId = assertSafeStorageSegment(
    manifest.document_id?.trim() || randomUUID(),
    'document_id',
  );
  const now = new Date().toISOString();

  if (reset) {
    // Scope deletes to this org so a foreign document_id can never wipe
    // another tenant's chunks/documents.
    await pool.query(
      `DELETE FROM knowledge_chunks
       WHERE document_id = $1
         AND document_id IN (SELECT id FROM knowledge_documents WHERE group_id = $2)`,
      [documentId, orgId],
    );
    await pool.query(`DELETE FROM knowledge_documents WHERE id = $1 AND group_id = $2`, [documentId, orgId]);
    if (env.RAG_SERVICE_URL.trim()) {
      await ragDeleteDocument(orgId, documentId).catch(() => undefined);
      await ragDeleteTable(orgId, documentId).catch(() => undefined);
    }
    await pool.query(
      `INSERT INTO knowledge_documents (
         id, filename, source_type, status, page_count, size, group_id, created_at
       ) VALUES ($1, $2, 'text', 'processing', 0, 0, $3, $4)`,
      [documentId, manifest.filename, orgId, now],
    );
    return { documentId, pageOffset: 0 };
  }

  const existing = await pool.query<{ page_count: number | null; group_id: string | null }>(
    `SELECT page_count, group_id FROM knowledge_documents WHERE id = $1`,
    [documentId],
  );
  const existingDoc = existing.rows[0];
  if (existingDoc && existingDoc.group_id !== orgId) {
    throw new Error(`document_id ${documentId} belongs to another organization`);
  }
  if (!existingDoc) {
    await pool.query(
      `INSERT INTO knowledge_documents (
         id, filename, source_type, status, page_count, size, group_id, created_at
       ) VALUES ($1, $2, 'text', 'processing', 0, 0, $3, $4)`,
      [documentId, manifest.filename, orgId, now],
    );
    return { documentId, pageOffset: 0 };
  }

  return {
    documentId,
    pageOffset: existingDoc.page_count ?? 0,
  };
}

export async function importPreembeddedKnowledgeChunks(
  pool: Pool,
  orgId: string,
  manifest: ImportKnowledgeVectorsManifest,
  chunks: PreembeddedKnowledgeChunkInput[],
  table?: ImportSurveyTableInput,
): Promise<{
  documentId: string;
  imported: number;
  totalPages: number;
  indexed: number;
  tableRows: number;
  extraTableRows: number;
}> {
  validateImportManifest(manifest);
  assertSafeStorageSegment(orgId, 'groupId');

  if (chunks.length === 0) {
    throw new Error('chunks must not be empty');
  }

  const tableRows = table?.rows ?? [];
  if (manifest.has_sql_table && tableRows.length === 0) {
    throw new Error('has_sql_table is set but table.rows is empty');
  }

  for (const chunk of chunks) {
    if (chunk.embedding.length !== env.VECTOR_STORE_DIMENSION) {
      throw new Error(
        `Chunk ${chunk.id ?? '(unknown)'} has dimension ${chunk.embedding.length}, `
        + `expected ${env.VECTOR_STORE_DIMENSION}`,
      );
    }
  }

  const reset = manifest.reset_document === true || manifest.batch_index === 0;
  const { documentId, pageOffset } = await ensureKnowledgeDocument(
    pool,
    orgId,
    manifest,
    reset,
  );

  const now = new Date().toISOString();
  const ragChunks: Array<{
    chunk_id: string;
    page_number: number;
    text: string;
    vector: number[];
    metadata?: Record<string, unknown>;
  }> = [];

  for (let i = 0; i < chunks.length; i++) {
    const pageNumber = pageOffset + i + 1;
    const chunk = chunks[i];
    const chunkId = chunk.id?.trim() || `${documentId}:${pageNumber}`;
    const textOssKey = await uploadChunkText(orgId, documentId, pageNumber, chunk.text);

    // ON CONFLICT (id) must not overwrite chunks owned by another document.
    const conflict = await pool.query<{ document_id: string }>(
      `SELECT document_id FROM knowledge_chunks WHERE id = $1`,
      [chunkId],
    );
    const conflictDoc = conflict.rows[0];
    if (conflictDoc && conflictDoc.document_id !== documentId) {
      throw new Error(`Chunk id ${chunkId} already belongs to another document`);
    }

    await pool.query(
      `INSERT INTO knowledge_chunks (
         id, document_id, page_number, content, search_text, embedding, text_oss_key, created_at
       ) VALUES ($1, $2, $3, $4, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET
         content = EXCLUDED.content,
         search_text = EXCLUDED.search_text,
         embedding = EXCLUDED.embedding,
         text_oss_key = EXCLUDED.text_oss_key`,
      [chunkId, documentId, pageNumber, chunk.text, null, textOssKey, now],
    );

    ragChunks.push({
      chunk_id: chunkId,
      page_number: pageNumber,
      text: chunk.text,
      vector: chunk.embedding,
      metadata: chunk.metadata,
    });
  }

  let indexed = 0;
  if (env.RAG_SERVICE_URL.trim()) {
    const result = await ragIndexBatch({
      groupId: orgId,
      documentId,
      filename: manifest.filename,
      chunks: ragChunks,
    });
    indexed = result.indexed;
  }

  let ingestedTableRows = 0;
  let ingestedExtraTableRows = 0;
  if (tableRows.length > 0) {
    if (!env.RAG_SERVICE_URL.trim()) {
      throw new Error('RAG_SERVICE_URL is required to ingest a survey table');
    }
    const tableResult = await ragIngestTable({
      groupId: orgId,
      documentId,
      filename: manifest.filename,
      rows: tableRows,
      catalog: table?.catalog,
      tableKind: table?.table_kind,
      schemaText: table?.schema_text,
      extraTables: table?.extra_tables?.map((extra) => ({
        rows: extra.rows,
        catalog: extra.catalog,
        tableKind: extra.table_kind,
        schemaText: extra.schema_text,
      })),
    });
    ingestedTableRows = tableResult.rowCount;
    ingestedExtraTableRows = tableResult.extraRowCount;
  }

  const totalPages = pageOffset + chunks.length;
  const isFinalBatch = manifest.total_batches !== undefined
    ? (manifest.batch_index ?? 0) + 1 >= manifest.total_batches
    : true;

  await pool.query(
    `UPDATE knowledge_documents
     SET page_count = $1,
         size = $1,
         filename = $2,
         status = $3
     WHERE id = $4`,
    [totalPages, manifest.filename, isFinalBatch ? 'completed' : 'partial', documentId],
  );

  return {
    documentId,
    imported: chunks.length,
    totalPages,
    indexed,
    tableRows: ingestedTableRows,
    extraTableRows: ingestedExtraTableRows,
  };
}
