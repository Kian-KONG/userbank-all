import { randomUUID } from 'node:crypto';
import { db } from '../../plugins/db.js';
import { eq, desc, and, or, isNull, inArray } from 'drizzle-orm';
import { knowledgeDocuments, knowledgeChunks } from './db/schema.js';
import { deleteDocumentFiles, uploadChunkText, pageTextSuffix, countPageImages, listDescIndexedPages, batchCountDescIndexedPagesInRange, getDocumentPageFullText } from './indexer/oss-storage.js';
import { deleteDocumentSource } from './indexer/document-source-storage.js';
import { detectDocumentFormat } from './indexer/document-renderer.js';
import { chunkContentPreview } from './chunk-content.js';
import { bumpKnowledgeGroupVersion, getKnowledgeGroupVersion } from './knowledge-cache.js';
import { toPgVector } from './pg-vector.js';
import { pool } from '../../plugins/db.js';
import { getCachedNativeDocChunks, setCachedNativeDocChunks } from '../chat/cache.js';
import pLimit from 'p-limit';
import { embed } from '../indexing/embedding.client.js';
import { cancelKnowledgeJobs, enqueueImageIndexJob, enqueueImageDocumentJob } from './queue/knowledge-jobs.js';
import {
  countPagesInRange,
  countIndexedChunkPagesInRange,
  batchCountIndexedChunkPagesInRange,
} from './document-chunks.js';

export {
  countPagesInRange,
  listIndexedChunkPages,
  countIndexedChunkPagesInRange,
  insertChunks,
  upsertChunk,
} from './document-chunks.js';

export interface DocumentRow {
  id: string;
  filename: string;
  sourceType: 'text' | 'image';
  status: 'pending' | 'processing' | 'completed' | 'partial' | 'failed' | 'cancelled';
  pageCount: number | null;
  expectedPageCount: number | null;
  size: number;
  groupId: string;
  userId: string | null;
  contentHash: string | null;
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

export interface KnowledgeManageOptions {
  /** User is on the org knowledgeWriters allowlist. */
  canManageOrgKnowledge?: boolean;
  /**
   * Org allows open member uploads (`fileUpload: true`).
   * Legacy orphans remain deletable by any member only in open-upload orgs.
   */
  orgFileUploadEnabled?: boolean;
}

function canManageNonSeedDocument(
  doc: Pick<DocumentRow, 'id' | 'userId'>,
  userSub: string,
  options?: KnowledgeManageOptions,
): boolean {
  if (isSeedKnowledgeDocument(doc.id)) return false;
  if (options?.canManageOrgKnowledge) return true;
  if (doc.userId === userSub) return true;
  if (isLegacyOrphanDocument(doc) && (options?.orgFileUploadEnabled ?? true)) return true;
  return false;
}

export function canUserDeleteDocument(
  doc: Pick<DocumentRow, 'id' | 'userId'>,
  userSub: string,
  options?: KnowledgeManageOptions,
): boolean {
  return canManageNonSeedDocument(doc, userSub, options);
}

export function canUserCancelDocument(
  doc: Pick<DocumentRow, 'id' | 'userId' | 'status'>,
  userSub: string,
  options?: KnowledgeManageOptions,
): boolean {
  if (!isDocumentIndexingActive(doc.status)) return false;
  return canManageNonSeedDocument(doc, userSub, options);
}

export function isRetryableImageDocument(
  doc: Pick<DocumentRow, 'sourceType' | 'status'>,
): boolean {
  return doc.sourceType === 'image' && (doc.status === 'failed' || doc.status === 'partial');
}

export function canUserRetryDocument(
  doc: Pick<DocumentRow, 'id' | 'userId' | 'status' | 'sourceType'>,
  userSub: string,
  options?: KnowledgeManageOptions,
): boolean {
  if (!isRetryableImageDocument(doc)) return false;
  return canManageNonSeedDocument(doc, userSub, options);
}

export function resolveExpectedPageCount(
  doc: Pick<DocumentRow, 'expectedPageCount' | 'pageCount'>,
  imageCount: number,
): number {
  return doc.expectedPageCount ?? doc.pageCount ?? imageCount;
}

export function isImageRenderIncomplete(
  _doc: Pick<DocumentRow, 'expectedPageCount' | 'pageCount'>,
  imageCount: number,
  expected: number,
): boolean {
  return expected > 0 && imageCount < expected;
}

export function isVisionIndexIncomplete(
  indexedDescPages: number,
  indexedChunkPages: number,
  expected: number,
): boolean {
  return expected > 0 && (indexedDescPages < expected || indexedChunkPages < expected);
}


export async function countDescIndexedPagesInRange(
  groupId: string,
  documentId: string,
  pageCount: number,
): Promise<number> {
  const pages = await listDescIndexedPages(groupId, documentId);
  return countPagesInRange(pages, pageCount);
}

export async function getImageDocumentIndexProgress(
  doc: Pick<DocumentRow, 'sourceType' | 'groupId' | 'id' | 'pageCount' | 'expectedPageCount'>,
): Promise<{ indexedDescPages: number; indexedChunkPages: number; expectedPageCount: number } | undefined> {
  if (doc.sourceType !== 'image') {
    return undefined;
  }
  const expectedPageCount = doc.expectedPageCount ?? doc.pageCount;
  if (!expectedPageCount || expectedPageCount <= 0) {
    return undefined;
  }
  const [indexedDescPages, indexedChunkPages] = await Promise.all([
    countDescIndexedPagesInRange(doc.groupId, doc.id, expectedPageCount),
    countIndexedChunkPagesInRange(doc.id, expectedPageCount),
  ]);
  return { indexedDescPages, indexedChunkPages, expectedPageCount };
}

export function isDocumentIndexingActive(status: string): boolean {
  return status === 'pending' || status === 'processing';
}

export interface DocumentListRow extends DocumentRow {
  indexedDescPages?: number;
  indexedChunkPages?: number;
}

export async function listDocuments(groupId: string, userSub: string): Promise<DocumentListRow[]> {
  const rows = await db.select().from(knowledgeDocuments)
    .where(and(
      eq(knowledgeDocuments.groupId, groupId),
      or(
        isNull(knowledgeDocuments.userId),
        eq(knowledgeDocuments.userId, userSub),
      ),
    ))
    .orderBy(desc(knowledgeDocuments.createdAt));

  const imageDocs = rows.filter((r) => {
    if (r.sourceType !== 'image') return false;
    const total = r.expectedPageCount ?? r.pageCount;
    return total != null && total > 0;
  });
  const docProgressKeys = imageDocs.map(doc => ({
    id: doc.id,
    pageCount: doc.expectedPageCount ?? doc.pageCount ?? 0,
  }));
  const [chunkCounts, descCounts] = await Promise.all([
    batchCountIndexedChunkPagesInRange(docProgressKeys),
    batchCountDescIndexedPagesInRange(groupId, docProgressKeys),
  ]);

  return rows.map((row) => {
    const total = row.expectedPageCount ?? row.pageCount;
    if (row.sourceType !== 'image' || !total || total <= 0) {
      return row as DocumentListRow;
    }
    return {
      ...row,
      indexedDescPages: descCounts.get(row.id) ?? 0,
      indexedChunkPages: chunkCounts.get(row.id) ?? 0,
    } as DocumentListRow;
  });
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
  userId: string | null,
  size = 0,
  contentHash?: string | null,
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
    contentHash: contentHash ?? null,
    createdAt: now,
  });
  return id;
}

export async function updateDocumentStatus(
  id: string,
  status: DocumentRow['status'],
  errorMsg?: string | null,
): Promise<void> {
  await db.update(knowledgeDocuments)
    .set({ status, errorMsg: errorMsg ?? null })
    .where(eq(knowledgeDocuments.id, id));
}

export async function markPartialIndexingProgress(documentId: string, message: string): Promise<void> {
  await db.update(knowledgeDocuments)
    .set({ status: 'partial', errorMsg: message })
    .where(eq(knowledgeDocuments.id, documentId));
}

export async function setPageCount(id: string, pageCount: number): Promise<void> {
  await db.update(knowledgeDocuments)
    .set({ pageCount })
    .where(eq(knowledgeDocuments.id, id));
}

export async function setExpectedPageCount(id: string, expectedPageCount: number): Promise<void> {
  await db.update(knowledgeDocuments)
    .set({ expectedPageCount })
    .where(eq(knowledgeDocuments.id, id));
}

export async function cancelDocumentIndexing(id: string): Promise<boolean> {
  const doc = await getDocument(id);
  if (!doc) return false;
  if (!isDocumentIndexingActive(doc.status)) return false;

  await cancelKnowledgeJobs(id);

  await db.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, id));

  await updateDocumentStatus(id, 'cancelled');
  await bumpKnowledgeGroupVersion(doc.groupId);
  return true;
}

export async function retryDocumentIndexing(id: string): Promise<
  | { ok: true; taskId: string; pageCount: number; indexedDescPages: number; indexedChunkPages: number }
  | { ok: false; reason: 'not_found' | 'not_retryable' | 'no_page_images' }
> {
  const doc = await getDocument(id);
  if (!doc) return { ok: false, reason: 'not_found' };
  if (!isRetryableImageDocument(doc)) {
    return { ok: false, reason: 'not_retryable' };
  }

  const imageCount = await countPageImages(doc.groupId, id);
  const expected = resolveExpectedPageCount(doc, imageCount);

  if (imageCount <= 0) {
    const format = detectDocumentFormat(doc.filename);
    if (!format) {
      return { ok: false, reason: 'no_page_images' };
    }

    await cancelKnowledgeJobs(id);
    await updateDocumentStatus(id, 'pending');
    await enqueueImageDocumentJob({
      documentId: id,
      groupId: doc.groupId,
      format,
      useStoredSource: true,
    });

    return {
      ok: true,
      taskId: id,
      pageCount: expected,
      indexedDescPages: 0,
      indexedChunkPages: 0,
    };
  }

  if (expected <= 0) {
    return { ok: false, reason: 'no_page_images' };
  }

  const indexedDescPages = await countDescIndexedPagesInRange(doc.groupId, id, expected);
  const indexedChunkPages = await countIndexedChunkPagesInRange(id, expected);

  await cancelKnowledgeJobs(id);
  await updateDocumentStatus(id, 'pending');

  if (isImageRenderIncomplete(doc, imageCount, expected)) {
    const format = detectDocumentFormat(doc.filename);
    if (!format) {
      return { ok: false, reason: 'no_page_images' };
    }

    await enqueueImageDocumentJob({
      documentId: id,
      groupId: doc.groupId,
      format,
      useStoredSource: true,
    });

    return { ok: true, taskId: id, pageCount: expected, indexedDescPages, indexedChunkPages };
  }

  if (isVisionIndexIncomplete(indexedDescPages, indexedChunkPages, expected)) {
    await setPageCount(id, expected);
    await enqueueImageIndexJob(id, doc.groupId, expected);
    return { ok: true, taskId: id, pageCount: expected, indexedDescPages, indexedChunkPages };
  }

  await setPageCount(id, expected);
  await enqueueImageIndexJob(id, doc.groupId, expected);
  return { ok: true, taskId: id, pageCount: expected, indexedDescPages, indexedChunkPages };
}

export async function deleteDocument(id: string): Promise<boolean> {
  const doc = await getDocument(id);
  if (!doc) return false;

  await cancelKnowledgeJobs(id);

  await deleteDocumentFiles(doc.groupId, id).catch(() => {});
  await deleteDocumentSource(doc.groupId, id).catch(() => {});

  await db.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, id));
  await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, id));

  await bumpKnowledgeGroupVersion(doc.groupId);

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

export async function getDocumentFilenames(
  docIds: string[],
): Promise<Map<string, string>> {
  if (docIds.length === 0) return new Map();
  const rows = await db.select({
    id: knowledgeDocuments.id,
    filename: knowledgeDocuments.filename,
  }).from(knowledgeDocuments)
    .where(inArray(knowledgeDocuments.id, docIds));
  return new Map(rows.map(r => [r.id, r.filename]));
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

  await pool.query(
    `UPDATE knowledge_chunks
     SET content = $1,
         search_text = $2,
         embedding = $3,
         embedding_vector = $4::vector,
         text_oss_key = $5
     WHERE id = $6`,
    [
      chunkContentPreview(newContent),
      newContent,
      JSON.stringify(vectors[0]),
      toPgVector(vectors[0]),
      key,
      chunkId,
    ],
  );

  await bumpKnowledgeGroupVersion(groupId);

  return { pageNumber, content: newContent };
}

export async function getAllChunksForIndex(groupId: string): Promise<Array<{
  id: string;
  documentId: string;
  pageNumber: number;
  sourceType: 'text' | 'image';
  content: string;
  embedding: number[] | null;
  textOssKey: string;
  imageOssKey: string | null;
}>> {
  const rows = await db.select({
    id: knowledgeChunks.id,
    documentId: knowledgeChunks.documentId,
    pageNumber: knowledgeChunks.pageNumber,
    sourceType: knowledgeDocuments.sourceType,
    content: knowledgeChunks.content,
    embedding: knowledgeChunks.embedding,
    textOssKey: knowledgeChunks.textOssKey,
    imageOssKey: knowledgeChunks.imageOssKey,
  }).from(knowledgeChunks)
    .innerJoin(
      knowledgeDocuments,
      eq(knowledgeChunks.documentId, knowledgeDocuments.id),
    )
    .where(and(
      eq(knowledgeDocuments.groupId, groupId),
      inArray(knowledgeDocuments.status, ['completed', 'partial']),
    ))
    .orderBy(knowledgeChunks.documentId, knowledgeChunks.pageNumber);

  return rows.map(r => ({
    id: r.id,
    documentId: r.documentId,
    pageNumber: r.pageNumber,
    sourceType: r.sourceType,
    content: r.content,
    embedding: r.embedding ? JSON.parse(r.embedding) as number[] : null,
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
  chunkIndex: number;
  sourcePageNumber?: number | null;
  /** @deprecated Use chunkIndex */
  pageNumber: number;
}>> {
  const version = await getKnowledgeGroupVersion(groupId);
  const cached = await getCachedNativeDocChunks(groupId, userSub, version);
  if (cached) {
    return cached.map(entry => ({
      ...entry,
      pageNumber: entry.chunkIndex,
    }));
  }

  const rows = await db.select({
    documentId: knowledgeDocuments.id,
    filename: knowledgeDocuments.filename,
    userId: knowledgeDocuments.userId,
    sourceType: knowledgeDocuments.sourceType,
    searchText: knowledgeChunks.searchText,
    preview: knowledgeChunks.content,
    pageNumber: knowledgeChunks.pageNumber,
    sourcePageNumber: knowledgeChunks.sourcePageNumber,
  }).from(knowledgeChunks)
    .innerJoin(knowledgeDocuments, eq(knowledgeChunks.documentId, knowledgeDocuments.id))
    .where(and(
      eq(knowledgeDocuments.groupId, groupId),
      inArray(knowledgeDocuments.status, ['completed', 'partial']),
      or(
        isNull(knowledgeDocuments.userId),
        eq(knowledgeDocuments.userId, userSub),
      ),
    ))
    .orderBy(knowledgeDocuments.id, knowledgeChunks.pageNumber);

  const limit = pLimit(12);
  const chunks = await Promise.all(
    rows.map(row => limit(async () => {
      const { userId: _userId, preview, searchText, sourceType, documentId, filename, pageNumber, sourcePageNumber } = row;
      let content = searchText || preview;
      if (!searchText || searchText.length <= preview.length) {
        try {
          content = await getDocumentPageFullText({ sourceType, groupId }, documentId, pageNumber);
        } catch {
          // Fall back to stored preview when OSS is unavailable.
        }
      }
      return {
        documentId,
        filename,
        content,
        chunkIndex: pageNumber,
        sourcePageNumber,
        pageNumber,
      };
    })),
  );

  const filtered = chunks.filter(chunk => chunk.content.trim().length > 0);
  await setCachedNativeDocChunks(
    groupId,
    userSub,
    version,
    filtered.map(({ documentId, filename, content, chunkIndex, sourcePageNumber }) => ({
      documentId,
      filename,
      content,
      chunkIndex,
      sourcePageNumber,
    })),
  );

  return filtered;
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
