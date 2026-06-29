import { pool } from '../../plugins/db.js';
import { db } from '../../plugins/db.js';
import { eq, inArray } from 'drizzle-orm';
import { knowledgeChunks } from './db/schema.js';
import { chunkContentPreview } from './chunk-content.js';
import { toPgVector } from './pg-vector.js';
import { bumpKnowledgeGroupVersion } from './knowledge-cache.js';

export function countPagesInRange(pages: number[], pageCount: number): number {
  return pages.filter(pageNumber => pageNumber >= 1 && pageNumber <= pageCount).length;
}

export async function listIndexedChunkPages(documentId: string): Promise<number[]> {
  const rows = await db.select({ pageNumber: knowledgeChunks.pageNumber })
    .from(knowledgeChunks)
    .where(eq(knowledgeChunks.documentId, documentId))
    .orderBy(knowledgeChunks.pageNumber);
  return rows.map(r => r.pageNumber);
}

export async function countIndexedChunkPagesInRange(
  documentId: string,
  pageCount: number,
): Promise<number> {
  const pages = await listIndexedChunkPages(documentId);
  return countPagesInRange(pages, pageCount);
}

export async function batchCountIndexedChunkPagesInRange(
  docs: Array<{ id: string; pageCount: number }>,
): Promise<Map<string, number>> {
  if (docs.length === 0) return new Map();

  const pageLimits = new Map(docs.map(doc => [doc.id, doc.pageCount]));
  const counts = new Map<string, number>(docs.map(doc => [doc.id, 0]));
  const rows = await db.select({
    documentId: knowledgeChunks.documentId,
    pageNumber: knowledgeChunks.pageNumber,
  })
    .from(knowledgeChunks)
    .where(inArray(knowledgeChunks.documentId, docs.map(doc => doc.id)));

  for (const row of rows) {
    const pageLimit = pageLimits.get(row.documentId);
    if (pageLimit === undefined) continue;
    if (row.pageNumber >= 1 && row.pageNumber <= pageLimit) {
      counts.set(row.documentId, (counts.get(row.documentId) ?? 0) + 1);
    }
  }

  return counts;
}

interface ChunkWriteInput {
  pageNumber: number;
  content: string;
  embedding: number[];
  textOssKey: string;
  imageOssKey?: string;
  /** PDF/PPTX source page; omit for text documents. */
  sourcePageNumber?: number;
}

async function writeChunkRow(
  documentId: string,
  chunk: ChunkWriteInput,
  createdAt: string,
): Promise<void> {
  const chunkId = `${documentId}:${chunk.pageNumber}`;
  const preview = chunkContentPreview(chunk.content);
  const embeddingJson = JSON.stringify(chunk.embedding);
  const embeddingVector = toPgVector(chunk.embedding);

  await pool.query(
    `INSERT INTO knowledge_chunks (
       id, document_id, page_number, source_page_number,
       content, search_text, embedding, embedding_vector,
       text_oss_key, image_oss_key, created_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::vector, $9, $10, $11)
     ON CONFLICT (id) DO UPDATE SET
       page_number = EXCLUDED.page_number,
       source_page_number = EXCLUDED.source_page_number,
       content = EXCLUDED.content,
       search_text = EXCLUDED.search_text,
       embedding = EXCLUDED.embedding,
       embedding_vector = EXCLUDED.embedding_vector,
       text_oss_key = EXCLUDED.text_oss_key,
       image_oss_key = EXCLUDED.image_oss_key`,
    [
      chunkId,
      documentId,
      chunk.pageNumber,
      chunk.sourcePageNumber ?? null,
      preview,
      chunk.content,
      embeddingJson,
      embeddingVector,
      chunk.textOssKey,
      chunk.imageOssKey ?? null,
      createdAt,
    ],
  );
}

export async function insertChunks(
  documentId: string,
  groupId: string,
  chunks: ChunkWriteInput[],
): Promise<void> {
  const now = new Date().toISOString();
  if (chunks.length === 0) return;

  for (const chunk of chunks) {
    await writeChunkRow(documentId, chunk, now);
  }

  await bumpKnowledgeGroupVersion(groupId);
}

export async function upsertChunk(
  documentId: string,
  groupId: string,
  chunk: ChunkWriteInput,
): Promise<void> {
  await writeChunkRow(documentId, chunk, new Date().toISOString());
  await bumpKnowledgeGroupVersion(groupId);
}
