import { randomUUID } from 'node:crypto';
import { db } from '../../plugins/db.js';
import { eq, desc, and } from 'drizzle-orm';
import { knowledgeDocuments, knowledgeChunks } from './db/schema.js';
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
  const rows = await db.select().from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.groupId, groupId))
    .orderBy(desc(knowledgeDocuments.createdAt));
  return rows as DocumentRow[];
}

export async function getDocument(id: string): Promise<DocumentRow | null> {
  const rows = await db.select().from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.id, id)).limit(1);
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
  await db.insert(knowledgeDocuments).values({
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
  await db.update(knowledgeDocuments)
    .set({ status: status as 'pending', errorMsg: errorMsg ?? null })
    .where(eq(knowledgeDocuments.id, id));
}

export async function setPageCount(id: string, pageCount: number): Promise<void> {
  await db.update(knowledgeDocuments)
    .set({ pageCount })
    .where(eq(knowledgeDocuments.id, id));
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

export async function deleteDocument(id: string): Promise<boolean> {
  const doc = await getDocument(id);
  if (!doc) return false;

  await deleteDocumentFiles(doc.groupId, id).catch(() => {});

  await db.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, id));
  await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, id));

  bm25RemoveDocument(id);
  cosineRemoveDocument(id);

  return true;
}

export async function getDocumentPages(documentId: string): Promise<Array<{
  pageNumber: number;
  content: string;
  textOssKey: string;
  imageOssKey: string | null;
}>> {
  const rows = await db.select().from(knowledgeChunks)
    .where(eq(knowledgeChunks.documentId, documentId))
    .orderBy(knowledgeChunks.pageNumber);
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
    id: knowledgeChunks.id,
    documentId: knowledgeChunks.documentId,
    pageNumber: knowledgeChunks.pageNumber,
    content: knowledgeChunks.content,
    embedding: knowledgeChunks.embedding,
    textOssKey: knowledgeChunks.textOssKey,
    imageOssKey: knowledgeChunks.imageOssKey,
  }).from(knowledgeChunks)
    .innerJoin(
      knowledgeDocuments,
      and(
        eq(knowledgeChunks.documentId, knowledgeDocuments.id),
        eq(knowledgeDocuments.groupId, groupId),
      ),
    )
    .orderBy(knowledgeChunks.documentId, knowledgeChunks.pageNumber);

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

export async function getAllChunksForNativeRag(groupId: string): Promise<Array<{
  documentId: string;
  filename: string;
  content: string;
  pageNumber: number;
}>> {
  const rows = await db.select({
    documentId: knowledgeDocuments.id,
    filename: knowledgeDocuments.filename,
    content: knowledgeChunks.content,
    pageNumber: knowledgeChunks.pageNumber,
  }).from(knowledgeChunks)
    .innerJoin(knowledgeDocuments, eq(knowledgeChunks.documentId, knowledgeDocuments.id))
    .where(eq(knowledgeDocuments.groupId, groupId))
    .orderBy(knowledgeDocuments.id, knowledgeChunks.pageNumber);
  return rows;
}
