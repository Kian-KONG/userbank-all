import { db } from '../../plugins/db.js';
import { eq, inArray } from 'drizzle-orm';
import { knowledgeChunks } from './db/schema.js';
import {
  bm25AddDocuments,
  bm25UpdateChunk,
  cosineAddVectors,
  cosineUpdateVector,
} from './retriever/index.js';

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

export async function insertChunks(
  documentId: string,
  chunks: Array<{
    pageNumber: number;
    content: string;
    embedding: number[];
    textOssKey: string;
    imageOssKey?: string;
  }>,
): Promise<void> {
  const now = new Date().toISOString();
  if (chunks.length === 0) return;
  await db.insert(knowledgeChunks).values(
    chunks.map(c => ({
      id: `${documentId}:${c.pageNumber}`,
      documentId,
      pageNumber: c.pageNumber,
      content: c.content,
      embedding: JSON.stringify(c.embedding),
      textOssKey: c.textOssKey,
      imageOssKey: c.imageOssKey ?? null,
      createdAt: now,
    })),
  );
}

export async function upsertChunk(
  documentId: string,
  chunk: {
    pageNumber: number;
    content: string;
    embedding: number[];
    textOssKey: string;
    imageOssKey?: string;
  },
): Promise<void> {
  const chunkId = `${documentId}:${chunk.pageNumber}`;
  const now = new Date().toISOString();
  const preview = chunk.content.slice(0, 200);

  const existing = await db.select({ id: knowledgeChunks.id })
    .from(knowledgeChunks)
    .where(eq(knowledgeChunks.id, chunkId))
    .limit(1);

  if (existing.length > 0) {
    await db.update(knowledgeChunks)
      .set({
        content: preview,
        embedding: JSON.stringify(chunk.embedding),
        textOssKey: chunk.textOssKey,
        imageOssKey: chunk.imageOssKey ?? null,
      })
      .where(eq(knowledgeChunks.id, chunkId));
    bm25UpdateChunk(chunkId, preview);
    cosineUpdateVector(chunkId, chunk.embedding);
    return;
  }

  await db.insert(knowledgeChunks).values({
    id: chunkId,
    documentId,
    pageNumber: chunk.pageNumber,
    content: preview,
    embedding: JSON.stringify(chunk.embedding),
    textOssKey: chunk.textOssKey,
    imageOssKey: chunk.imageOssKey ?? null,
    createdAt: now,
  });
  bm25AddDocuments([{ id: chunkId, content: preview }]);
  cosineAddVectors([{ id: chunkId, embedding: chunk.embedding }]);
}
