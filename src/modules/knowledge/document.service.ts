import { randomUUID } from 'node:crypto';
import { db } from '../../plugins/db.js';
import { eq, desc, and, or, isNull, inArray } from 'drizzle-orm';
import { knowledgeDocuments, knowledgeChunks } from './db/schema.js';
import { deleteDocumentFiles, uploadChunkText, pageTextSuffix } from './indexer/oss-storage.js';
import { bm25RemoveDocument, cosineRemoveDocument, bm25UpdateChunk, cosineUpdateVector } from './retriever/index.js';
import { embed } from '../indexing/embedding.client.js';
import { cancelKnowledgeJobs } from './queue/knowledge-jobs.js';

export interface DocumentRow {
  id: string;
  filename: string;
  sourceType: 'text' | 'image';
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  pageCount: number | null;
  size: number;
  groupId: string;
  userId: string | null;
  errorMsg: string | null;
  createdAt: string;
}

export function isDocumentVisibleToUser(
  doc: Pick<DocumentRow, 'userId'>,
  userSub: string,
): boolean {
  return doc.userId == null || doc.userId === userSub;
}

export function isSeedKnowledgeDocument(docId: string): boolean {
  return docId.includes('::seed-knowledge::');
}

/** Pre–user-isolation uploads: visible to the org but with no owner on the row. */
export function isLegacyOrphanDocument(
  doc: Pick<DocumentRow, 'id' | 'userId'>,
): boolean {
  return doc.userId == null && !isSeedKnowledgeDocument(doc.id);
}

export function canUserDeleteDocument(
  doc: Pick<DocumentRow, 'id' | 'userId'>,
  userSub: string,
): boolean {
  if (isLegacyOrphanDocument(doc)) return true;
  return doc.userId === userSub;
}

export function canUserCancelDocument(
  doc: Pick<DocumentRow, 'id' | 'userId' | 'status'>,
  userSub: string,
): boolean {
  if (!isDocumentIndexingActive(doc.status)) return false;
  if (isLegacyOrphanDocument(doc)) return true;
  return doc.userId === userSub;
}

export function isDocumentIndexingActive(status: string): boolean {
  return status === 'pending' || status === 'processing';
}

export async function listDocuments(groupId: string, userSub: string): Promise<DocumentRow[]> {
  const rows = await db.select().from(knowledgeDocuments)
    .where(and(
      eq(knowledgeDocuments.groupId, groupId),
      or(
        isNull(knowledgeDocuments.userId),
        eq(knowledgeDocuments.userId, userSub),
      ),
    ))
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
  userId: string,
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
    userId,
    createdAt: now,
  });
  return id;
}

export async function updateDocumentStatus(
  id: string,
  status: DocumentRow['status'] | 'cancelled',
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

export async function cancelDocumentIndexing(id: string): Promise<boolean> {
  const doc = await getDocument(id);
  if (!doc) return false;
  if (!isDocumentIndexingActive(doc.status)) return false;

  await cancelKnowledgeJobs(id);

  await db.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, id));
  bm25RemoveDocument(id);
  cosineRemoveDocument(id);

  await updateDocumentStatus(id, 'cancelled');
  return true;
}

export async function deleteDocument(id: string): Promise<boolean> {
  const doc = await getDocument(id);
  if (!doc) return false;

  await cancelKnowledgeJobs(id);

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

export async function getDocumentSourceTypes(
  docIds: string[],
): Promise<Map<string, 'text' | 'image'>> {
  if (docIds.length === 0) return new Map();
  const rows = await db.select({
    id: knowledgeDocuments.id,
    sourceType: knowledgeDocuments.sourceType,
  }).from(knowledgeDocuments)
    .where(inArray(knowledgeDocuments.id, docIds));
  return new Map(rows.map(r => [r.id, r.sourceType]));
}

export async function updatePageContent(
  documentId: string,
  pageNumber: number,
  newContent: string,
  groupId: string,
): Promise<{ pageNumber: number; content: string } | null> {
  const doc = await getDocument(documentId);
  if (!doc) return null;

  const rows = await db.select().from(knowledgeChunks)
    .where(and(eq(knowledgeChunks.documentId, documentId), eq(knowledgeChunks.pageNumber, pageNumber)))
    .limit(1);
  const chunk = rows[0];
  if (!chunk) return null;

  const vectors = await embed([newContent]);
  if (!vectors?.[0]) throw new Error('Embedding failed during page update');

  const chunkId = `${documentId}:${pageNumber}`;
  const key = await uploadChunkText(groupId, documentId, pageNumber, newContent, pageTextSuffix(doc.sourceType));

  await db.update(knowledgeChunks)
    .set({
      content: newContent.slice(0, 200),
      embedding: JSON.stringify(vectors[0]),
      textOssKey: key,
    })
    .where(eq(knowledgeChunks.id, chunkId));

  bm25UpdateChunk(chunkId, newContent.slice(0, 200));
  cosineUpdateVector(chunkId, vectors[0]);

  return { pageNumber, content: newContent };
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

export async function getAllChunksForNativeRag(
  groupId: string,
  userSub: string,
): Promise<Array<{
  documentId: string;
  filename: string;
  content: string;
  pageNumber: number;
}>> {
  const rows = await db.select({
    documentId: knowledgeDocuments.id,
    filename: knowledgeDocuments.filename,
    userId: knowledgeDocuments.userId,
    content: knowledgeChunks.content,
    pageNumber: knowledgeChunks.pageNumber,
  }).from(knowledgeChunks)
    .innerJoin(knowledgeDocuments, eq(knowledgeChunks.documentId, knowledgeDocuments.id))
    .where(and(
      eq(knowledgeDocuments.groupId, groupId),
      or(
        isNull(knowledgeDocuments.userId),
        eq(knowledgeDocuments.userId, userSub),
      ),
    ))
    .orderBy(knowledgeDocuments.id, knowledgeChunks.pageNumber);
  return rows.map(({ userId: _userId, ...row }) => row);
}

export async function filterAccessibleChunkIds(
  chunkIds: string[],
  groupId: string,
  userSub: string,
): Promise<string[]> {
  if (chunkIds.length === 0) return [];

  const docIds = [...new Set(chunkIds.map((id) => id.split(':')[0]))];
  const rows = await db.select({
    id: knowledgeDocuments.id,
    userId: knowledgeDocuments.userId,
  }).from(knowledgeDocuments)
    .where(and(
      eq(knowledgeDocuments.groupId, groupId),
      inArray(knowledgeDocuments.id, docIds),
    ));

  const allowedDocIds = new Set(
    rows
      .filter((row) => isDocumentVisibleToUser(row, userSub))
      .map((row) => row.id),
  );

  return chunkIds.filter((id) => allowedDocIds.has(id.split(':')[0]));
}
