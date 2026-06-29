#!/usr/bin/env npx tsx
/**
 * One-click migration: copy embeddings from PostgreSQL pgvector tables into Qdrant.
 *
 * Usage:
 *   SOURCE_DATABASE_URL='postgresql://...' QDRANT_URL='http://localhost:6333' \
 *     npm run migrate:pgvector-to-qdrant
 *
 * Optional:
 *   QDRANT_API_KEY=...
 *   QDRANT_COLLECTION=knowledge_chunks
 *   VECTOR_STORE_DIMENSION=1024
 *   MIGRATE_BATCH_SIZE=200
 *   MIGRATE_INCLUDE_LEGACY_DOCUMENT_CHUNKS=1
 *   DRY_RUN=1
 */
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

const SOURCE_DATABASE_URL = process.env.SOURCE_DATABASE_URL ?? process.env.DATABASE_URL;
const QDRANT_URL = process.env.QDRANT_URL ?? 'http://localhost:6333';
const QDRANT_API_KEY = process.env.QDRANT_API_KEY ?? '';
const QDRANT_COLLECTION = process.env.QDRANT_COLLECTION ?? 'knowledge_chunks';
const VECTOR_STORE_DIMENSION = Number(process.env.VECTOR_STORE_DIMENSION ?? 1024);
const BATCH_SIZE = Number(process.env.MIGRATE_BATCH_SIZE ?? 200);
const INCLUDE_LEGACY = process.env.MIGRATE_INCLUDE_LEGACY_DOCUMENT_CHUNKS === '1'
  || process.env.MIGRATE_INCLUDE_LEGACY_DOCUMENT_CHUNKS === 'true';
const DRY_RUN = process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true';

process.env.QDRANT_URL = QDRANT_URL;
process.env.QDRANT_API_KEY = QDRANT_API_KEY;
process.env.QDRANT_COLLECTION = QDRANT_COLLECTION;
process.env.VECTOR_STORE_DIMENSION = String(VECTOR_STORE_DIMENSION);
process.env.VECTOR_STORE = 'qdrant';

interface SourceRow {
  chunk_id: string;
  document_id: string;
  page_number: number;
  content: string;
  embedding_text: string;
  group_id: string;
}

interface VectorPointInput {
  id: string;
  embedding: number[];
  groupId: string;
  documentId?: string;
  pageNumber?: number;
  content?: string;
}

function parseEmbedding(raw: string): number[] {
  const trimmed = raw.trim();
  const parsed = JSON.parse(trimmed) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('embedding is not an array');
  }
  if (parsed.length !== VECTOR_STORE_DIMENSION) {
    throw new Error(`expected ${VECTOR_STORE_DIMENSION} dimensions, got ${parsed.length}`);
  }
  return parsed.map((value) => Number(value));
}

function toPoint(row: SourceRow): VectorPointInput {
  return {
    id: row.chunk_id,
    embedding: parseEmbedding(row.embedding_text),
    groupId: row.group_id,
    documentId: row.document_id,
    pageNumber: row.page_number,
    content: row.content,
  };
}

async function fetchKnowledgeRows(pool: Pool): Promise<SourceRow[]> {
  const { rows } = await pool.query<SourceRow>(
    `SELECT
       kc.id AS chunk_id,
       kc.document_id,
       kc.page_number,
       kc.content,
       kc.embedding::text AS embedding_text,
       kd.group_id
     FROM knowledge_chunks kc
     INNER JOIN knowledge_documents kd ON kd.id = kc.document_id
     WHERE kc.embedding IS NOT NULL
     ORDER BY kc.id`,
  );
  return rows;
}

async function fetchLegacyDocumentRows(pool: Pool): Promise<SourceRow[]> {
  const { rows } = await pool.query<SourceRow>(
    `SELECT
       dc.id AS chunk_id,
       dc.document_id,
       dc.chunk_index AS page_number,
       dc.content,
       dc.embedding::text AS embedding_text,
       COALESCE(NULLIF(d.group_id, ''), 'legacy') AS group_id
     FROM document_chunks dc
     LEFT JOIN documents d ON d.id = dc.document_id
     WHERE dc.embedding IS NOT NULL
     ORDER BY dc.id`,
  );
  return rows;
}

async function main(): Promise<void> {
  if (!SOURCE_DATABASE_URL) {
    throw new Error('SOURCE_DATABASE_URL (or DATABASE_URL) is required');
  }

  const { ensureKnowledgeCollection, getQdrantClient } = await import('../src/plugins/qdrant.js');
  const { qdrantVectorStore } = await import('../src/modules/knowledge/retriever/vector-store.js');

  console.info(`Source PostgreSQL: ${SOURCE_DATABASE_URL.replace(/:[^:@/]+@/, ':***@')}`);
  console.info(`Target Qdrant: ${QDRANT_URL} / collection=${QDRANT_COLLECTION}`);
  console.info(`Batch size: ${BATCH_SIZE}${DRY_RUN ? ' (dry-run)' : ''}`);

  const pool = new Pool({ connectionString: SOURCE_DATABASE_URL });
  try {
    const knowledgeRows = await fetchKnowledgeRows(pool);
    const legacyRows = INCLUDE_LEGACY ? await fetchLegacyDocumentRows(pool) : [];
    const allRows = [...knowledgeRows, ...legacyRows];

    console.info(`Found ${knowledgeRows.length} knowledge_chunks row(s)`);
    if (INCLUDE_LEGACY) {
      console.info(`Found ${legacyRows.length} legacy document_chunks row(s)`);
    }

    if (allRows.length === 0) {
      console.info('Nothing to migrate.');
      return;
    }

    if (!DRY_RUN) {
      await ensureKnowledgeCollection();
      const info = await getQdrantClient().getCollection(QDRANT_COLLECTION);
      console.info(`Qdrant collection ready (existing points: ${info.points_count ?? 0})`);
    }

    let migrated = 0;
    let failed = 0;

    for (let offset = 0; offset < allRows.length; offset += BATCH_SIZE) {
      const slice = allRows.slice(offset, offset + BATCH_SIZE);
      const points: VectorPointInput[] = [];

      for (const row of slice) {
        try {
          points.push(toPoint(row));
        } catch (error) {
          failed += 1;
          const message = error instanceof Error ? error.message : String(error);
          console.warn(`Skip ${row.chunk_id}: ${message}`);
        }
      }

      if (points.length > 0) {
        if (DRY_RUN) {
          console.info(`[dry-run] would upsert ${points.length} points`);
        } else {
          const grouped = new Map<string, VectorPointInput[]>();
          for (const point of points) {
            const batch = grouped.get(point.groupId) ?? [];
            batch.push(point);
            grouped.set(point.groupId, batch);
          }
          for (const [groupId, batch] of grouped) {
            await qdrantVectorStore.cosineAddVectors(
              groupId,
              batch.map((point) => ({
                id: point.id,
                embedding: point.embedding,
                documentId: point.documentId,
                pageNumber: point.pageNumber,
                content: point.content,
              })),
            );
          }
        }
      }

      migrated += points.length;
      console.info(`Migrated ${migrated}/${allRows.length} (${failed} skipped)`);
    }

    if (!DRY_RUN) {
      const info = await getQdrantClient().getCollection(QDRANT_COLLECTION);
      console.info(`Done. Qdrant points_count=${info.points_count ?? 0}, migrated=${migrated}, skipped=${failed}`);
    } else {
      console.info(`Dry run complete. Would migrate ${migrated} point(s), skipped ${failed}.`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
