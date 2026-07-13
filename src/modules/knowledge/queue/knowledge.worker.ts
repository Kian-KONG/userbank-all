import { Job, Worker } from 'bullmq';
import { getRedis } from '../../../plugins/queue.js';
import { indexText } from '../indexer/text-indexer.js';
import { indexImage, INDEXING_CANCELLED_ERROR } from '../indexer/image-indexer.js';
import { renderDocumentBufferIncremental, getDocumentBufferPageCount } from '../indexer/document-renderer.js';
import { uploadPageImage, listPageImageNumbers, countPageImages } from '../indexer/oss-storage.js';
import { readDocumentSource, readTextSource, type TextSourceExtension } from '../indexer/document-source-storage.js';
import {
  updateDocumentStatus,
  markPartialIndexingProgress,
  setPageCount,
  setExpectedPageCount,
  insertChunks,
  getDocument,
  isDocumentIndexingActive,
  listIndexedChunkPages,
  countIndexedChunkPagesInRange,
} from '../document.service.js';
import { isDocumentDeleted } from '../document-access.js';
import { bumpKnowledgeGroupVersion } from '../knowledge-cache.js';
import { db } from '../../../plugins/db.js';
import { knowledgeChunks } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { unlink, access, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { env } from '../../../config/env.js';

interface TextJobData {
  documentId: string;
  groupId: string;
  filePath?: string;
  useStoredSource?: boolean;
  fileExt?: TextSourceExtension;
}
interface ImageJobData { documentId: string; groupId: string; pageCount: number; }
interface DocumentImageJobData {
  documentId: string;
  filePath?: string;
  groupId: string;
  format: 'pdf';
  useStoredSource?: boolean;
}
type JobData = TextJobData | ImageJobData | DocumentImageJobData;

async function resolveTextJobFilePath(
  tData: TextJobData,
  documentId: string,
): Promise<string | null> {
  if (tData.useStoredSource) {
    const ext = tData.fileExt ?? 'txt';
    const stored = await readTextSource(tData.groupId, documentId, ext);
    if (!stored) return null;
    const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
    await writeFile(tmpFile, stored);
    return tmpFile;
  }

  const filePath = tData.filePath;
  if (!filePath) return null;
  try {
    await access(filePath);
    return filePath;
  } catch {
    return null;
  }
}

function jobFilePath(job: Job<JobData>): string | undefined {
  if (job.name === 'knowledge-index-text') {
    return (job.data as TextJobData).filePath;
  }
  if (job.name === 'knowledge-index-image-document') {
    return (job.data as DocumentImageJobData).filePath;
  }
  return undefined;
}

async function unlinkJobTempFile(job: Job<JobData>): Promise<void> {
  const filePath = jobFilePath(job);
  if (filePath) {
    await unlink(filePath).catch(() => {});
  }
}

async function markProcessing(documentId: string): Promise<void> {
  await updateDocumentStatus(documentId, 'processing');
}

async function markCompleted(documentId: string): Promise<void> {
  await updateDocumentStatus(documentId, 'completed');
}

async function markFailed(documentId: string, message: string): Promise<void> {
  await updateDocumentStatus(documentId, 'failed', message);
}

async function rollbackPartialChunks(documentId: string, groupId: string): Promise<void> {
  await db.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, documentId));
  await bumpKnowledgeGroupVersion(groupId);
}

function isFinalJobAttempt(job: Job<JobData>): boolean {
  const maxAttempts = job.opts.attempts ?? 1;
  return job.attemptsMade + 1 >= maxAttempts;
}

async function isIndexingStillActive(documentId: string): Promise<boolean> {
  const doc = await getDocument(documentId);
  if (!doc || isDocumentDeleted(doc)) return false;
  return isDocumentIndexingActive(doc.status);
}

function isIndexingCancelledError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return message === INDEXING_CANCELLED_ERROR;
}

async function finishImageIndexJob(
  documentId: string,
  groupId: string,
  pageCount: number,
): Promise<void> {
  await setPageCount(documentId, pageCount);
  try {
    await indexImage(
      documentId,
      groupId,
      pageCount,
      () => isIndexingStillActive(documentId),
    );
  } catch (err) {
    if (isIndexingCancelledError(err)) {
      return;
    }
    throw err;
  }
  if (!(await isIndexingStillActive(documentId))) {
    return;
  }

  const doc = await getDocument(documentId);
  if (!doc) return;

  const expected = doc.expectedPageCount ?? doc.pageCount ?? pageCount;
  const imageCount = await countPageImages(groupId, documentId);
  const indexedChunkPages = expected > 0
    ? await countIndexedChunkPagesInRange(documentId, expected)
    : (await listIndexedChunkPages(documentId)).length;

  if (imageCount >= expected && indexedChunkPages >= expected) {
    await markCompleted(documentId);
    return;
  }

  await markPartialIndexingProgress(
    documentId,
    `Indexing incomplete (${indexedChunkPages}/${expected} pages searchable, ${imageCount}/${expected} page images; use Continue to resume)`,
  );
}

async function markImageJobFailedIfNeeded(
  job: Job<JobData>,
  documentId: string,
  err: unknown,
): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  if (isIndexingCancelledError(err)) {
    return;
  }
  if (!isFinalJobAttempt(job)) {
    throw err;
  }

  const doc = await getDocument(documentId);
  if (!doc) throw err;

  const expected = doc.expectedPageCount ?? doc.pageCount;
  const pageLimit = expected && expected > 0 ? expected : doc.pageCount;
  const indexedChunkPages = pageLimit
    ? await countIndexedChunkPagesInRange(documentId, pageLimit)
    : (await listIndexedChunkPages(documentId)).length;
  if (indexedChunkPages > 0 && pageLimit && indexedChunkPages < pageLimit) {
    await markPartialIndexingProgress(
      documentId,
      `${message} (${indexedChunkPages}/${pageLimit} pages indexed; use Continue to resume)`,
    );
    return;
  }

  if (await isIndexingStillActive(documentId)) {
    await markFailed(documentId, message);
  }
  throw err;
}

async function processJob(job: Job<JobData>) {
  const jobName = job.name;
  const documentId = (job.data as TextJobData).documentId;

  const doc = await getDocument(documentId);

  if (!doc) {
    await unlinkJobTempFile(job);
    console.warn(`Skipping stale job: Knowledge document ${documentId} no longer exists`);
    return;
  }

  if (isDocumentDeleted(doc)) {
    await unlinkJobTempFile(job);
    console.warn(`Skipping job: Knowledge document ${documentId} is soft-deleted`);
    return;
  }

  if (doc.status === 'completed') {
    await unlinkJobTempFile(job);
    return;
  }

  if (doc.status === 'cancelled') {
    await unlinkJobTempFile(job);
    return;
  }

  if (jobName === 'knowledge-index-text') {
    const tData = job.data as TextJobData;
    const filePath = await resolveTextJobFilePath(tData, documentId);
    if (!filePath) {
      const detail = tData.useStoredSource
        ? 'Original text source file not found'
        : `Temp file not found: ${tData.filePath ?? '(none)'}`;
      await markFailed(documentId, detail);
      return;
    }

    try {
      await markProcessing(documentId);
      const chunks = await indexText(documentId, filePath, tData.groupId);
      if (!(await isIndexingStillActive(documentId))) {
        await unlink(filePath).catch(() => {});
        return;
      }
      await setPageCount(documentId, chunks.length);
      await insertChunks(documentId, tData.groupId, chunks);
      if (!(await isIndexingStillActive(documentId))) {
        await rollbackPartialChunks(documentId, tData.groupId);
        await unlink(filePath).catch(() => {});
        return;
      }
      await markCompleted(documentId);
      await unlink(filePath).catch(() => {});
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await rollbackPartialChunks(documentId, tData.groupId);
      if (isFinalJobAttempt(job) && (await isIndexingStillActive(documentId))) {
        await markFailed(documentId, message);
        await unlink(filePath).catch(() => {});
      }
      throw err;
    }
  } else if (jobName === 'knowledge-index-image') {
    const iData = job.data as ImageJobData;
    try {
      await markProcessing(documentId);
      await finishImageIndexJob(documentId, iData.groupId, iData.pageCount);
    } catch (err) {
      await markImageJobFailedIfNeeded(job, documentId, err);
    }
  } else if (jobName === 'knowledge-index-image-document') {
    const dData = job.data as DocumentImageJobData;
    const filePath = dData.filePath;
    let uploadedCount = 0;

    let buffer: Buffer;
    if (dData.useStoredSource || !filePath) {
      const stored = await readDocumentSource(dData.groupId, documentId, dData.format);
      if (!stored) {
        await markFailed(documentId, 'Original document source file not found');
        return;
      }
      buffer = stored;
    } else {
      try {
        await access(filePath);
        buffer = await readFile(filePath);
      } catch {
        const stored = await readDocumentSource(dData.groupId, documentId, dData.format);
        if (!stored) {
          await markFailed(documentId, `Temp file not found: ${filePath}`);
          return;
        }
        buffer = stored;
      }
    }

    const expectedPageCount = await getDocumentBufferPageCount(buffer, dData.format);
    await setExpectedPageCount(documentId, expectedPageCount);

    const existingPages = await listPageImageNumbers(dData.groupId, documentId);
    const startPage = existingPages.length > 0 ? Math.max(...existingPages) + 1 : 1;

    try {
      await markProcessing(documentId);
      const totalPages = await renderDocumentBufferIncremental(
        buffer,
        dData.format,
        startPage,
        async (pageNumber, pageBuffer) => {
          await uploadPageImage(dData.groupId, documentId, pageNumber, pageBuffer);
          uploadedCount = pageNumber;
        },
      );

      if (!(await isIndexingStillActive(documentId))) {
        if (filePath) await unlink(filePath).catch(() => {});
        return;
      }

      if (filePath) await unlink(filePath).catch(() => {});
      await setPageCount(documentId, totalPages);
      await finishImageIndexJob(documentId, dData.groupId, totalPages);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (uploadedCount > 0) {
        await setPageCount(documentId, uploadedCount);
        await markPartialIndexingProgress(
          documentId,
          `${message} (${uploadedCount}/${expectedPageCount} page images saved; use Continue to resume)`,
        );
        if (filePath && isFinalJobAttempt(job)) {
          await unlink(filePath).catch(() => {});
        }
        return;
      }
      if (isFinalJobAttempt(job) && filePath) {
        await unlink(filePath).catch(() => {});
      }
      await markImageJobFailedIfNeeded(job, documentId, err);
    }
  }
}

export function startKnowledgeWorker() {
  const worker = new Worker('knowledge', processJob, {
    connection: getRedis(),
    concurrency: env.INDEXING_CONCURRENCY,
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 50 },
  });
  worker.on('failed', (job, err) => {
    const message = err?.message ?? String(err);
    console.error(`Knowledge job ${job?.id} failed:`, message);
    if (!job) return;
    void (async () => {
      const documentId = (job.data as TextJobData).documentId;
      const maxAttempts = job.opts.attempts ?? 1;
      if (job.attemptsMade < maxAttempts) return;

      const isImageJob = job.name === 'knowledge-index-image'
        || job.name === 'knowledge-index-image-document';
      if (isImageJob) {
        const doc = await getDocument(documentId);
        if (doc?.status === 'failed' || doc?.status === 'partial') return;
      }

      if (!(await isIndexingStillActive(documentId))) return;
      await markFailed(documentId, message);
      await unlinkJobTempFile(job);
    })().catch((markErr) => {
      console.error(`Failed to mark knowledge document ${job.id} as failed:`, markErr);
    });
  });
  return worker;
}
