import { randomUUID } from 'node:crypto';
import { db } from '../../plugins/db.js';
import { eq, desc, and } from 'drizzle-orm';
import { knowledgeV2Documents, knowledgeV2Chunks } from './db/schema.js';
import { deleteDocumentFiles } from './indexer/oss-storage.js';
import { bm25RemoveDocument, cosineRemoveDocument } from './retriever/index.js';

export interface DocumentRow {
  id: string;
  filename: string;
  sourceType: 'text' | 'image';
  status: string;
  pageCount: number | null;
  size: number;
  groupId: string;
  errorMsg: string | null;
  createdAt: string;
}

export async function listDocuments(groupId: string): Promise<DocumentRow[]> {
  const rows = await db.select().from(knowledgeV2Documents)
    .where(eq(knowledgeV2Documents.groupId, groupId))
    .orderBy(desc(knowledgeV2Documents.createdAt));
  return rows as DocumentRow[];
}

export async function getDocument(id: string): Promise<DocumentRow | null> {
  const rows = await db.select().from(knowledgeV2Documents)
    .where(eq(knowledgeV2Documents.id, id)).limit(1);
  return (rows[0] ?? null) as DocumentRow | null;
}

export async function createDocument(
  filename: string,
  sourceType: 'text' | 'image',
  groupId: string,
  size = 0,
): Promise<string> {
  const id = randomUUID();
  const now = new Date().toISOString();
  await db.insert(knowledgeV2Documents).values({
    id,
    filename,
    sourceType,
    status: 'pending',
    size,
    groupId,
    createdAt: now,
  });
  return id;
}

export async function updateDocumentStatus(
  id: string,
  status: string,
  errorMsg?: string,
): Promise<void> {
  await db.update(knowledgeV2Documents)
    .set({ status: status as 'pending', errorMsg: errorMsg ?? null })
    .where(eq(knowledgeV2Documents.id, id));
}

export async function setPageCount(id: string, pageCount: number): Promise<void> {
  await db.update(knowledgeV2Documents)
    .set({ pageCount })
    .where(eq(knowledgeV2Documents.id, id));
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
  for (const c of chunks) {
    await db.insert(knowledgeV2Chunks).values({
      id: `${documentId}:${c.pageNumber}`,
      documentId,
      pageNumber: c.pageNumber,
      content: c.content,
      embedding: JSON.stringify(c.embedding),
      textOssKey: c.textOssKey,
      imageOssKey: c.imageOssKey ?? null,
      createdAt: now,
    });
  }
}

export async function deleteDocument(id: string): Promise<boolean> {
  const doc = await getDocument(id);
  if (!doc) return false;

  bm25RemoveDocument(id);
  cosineRemoveDocument(id);

  await deleteDocumentFiles(doc.groupId, id).catch(() => {});

  await db.delete(knowledgeV2Chunks).where(eq(knowledgeV2Chunks.documentId, id));
  await db.delete(knowledgeV2Documents).where(eq(knowledgeV2Documents.id, id));

  return true;
}

export async function getDocumentPages(documentId: string): Promise<Array<{
  pageNumber: number;
  content: string;
  textOssKey: string;
  imageOssKey: string | null;
}>> {
  const rows = await db.select().from(knowledgeV2Chunks)
    .where(eq(knowledgeV2Chunks.documentId, documentId))
    .orderBy(knowledgeV2Chunks.pageNumber);
  return rows.map(r => ({
    pageNumber: r.pageNumber,
    content: r.content,
    textOssKey: r.textOssKey,
    imageOssKey: r.imageOssKey,
  }));
}

export async function getAllChunksForIndex(groupId: string): Promise<Array<{
  id: string;
  documentId: string;
  pageNumber: number;
  content: string;
  embedding: number[];
  textOssKey: string;
  imageOssKey: string | null;
}>> {
  const rows = await db.select({
    id: knowledgeV2Chunks.id,
    documentId: knowledgeV2Chunks.documentId,
    pageNumber: knowledgeV2Chunks.pageNumber,
    content: knowledgeV2Chunks.content,
    embedding: knowledgeV2Chunks.embedding,
    textOssKey: knowledgeV2Chunks.textOssKey,
    imageOssKey: knowledgeV2Chunks.imageOssKey,
  }).from(knowledgeV2Chunks)
    .innerJoin(
      knowledgeV2Documents,
      and(
        eq(knowledgeV2Chunks.documentId, knowledgeV2Documents.id),
        eq(knowledgeV2Documents.groupId, groupId),
      ),
    )
    .orderBy(knowledgeV2Chunks.documentId, knowledgeV2Chunks.pageNumber);

  return rows.map(r => ({
    id: r.id,
    documentId: r.documentId,
    pageNumber: r.pageNumber,
    content: r.content,
    embedding: JSON.parse(r.embedding) as number[],
    textOssKey: r.textOssKey,
    imageOssKey: r.imageOssKey,
  }));
}
