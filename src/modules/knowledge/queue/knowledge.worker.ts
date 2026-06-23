import { Job, Worker } from 'bullmq';
import { getRedis } from '../../../plugins/queue.js';
import { indexText } from '../indexer/text-indexer.js';
import { indexImage } from '../indexer/image-indexer.js';
import {
  updateDocumentStatus,
  setPageCount,
  insertChunks,
  getDocument,
  isDocumentIndexingActive,
} from '../document.service.js';
import {
  bm25AddDocuments,
  cosineAddVectors,
  bm25RemoveDocument,
  cosineRemoveDocument,
} from '../retriever/index.js';
import { unlink, access } from 'node:fs/promises';
import { env } from '../../../config/env.js';

interface TextJobData { documentId: string; filePath: string; groupId: string; }
interface ImageJobData { documentId: string; groupId: string; pageCount: number; }
type JobData = TextJobData | ImageJobData;

async function markProcessing(documentId: string): Promise<void> {
  await updateDocumentStatus(documentId, 'processing');
}

async function markCompleted(documentId: string): Promise<void> {
  await updateDocumentStatus(documentId, 'completed');
}

async function markFailed(documentId: string, message: string): Promise<void> {
  await updateDocumentStatus(documentId, 'failed', message);
}

function isFinalJobAttempt(job: Job<JobData>): boolean {
  const maxAttempts = job.opts.attempts ?? 1;
  // attemptsMade is 0-based while the processor is running; +1 is the current attempt.
  return job.attemptsMade + 1 >= maxAttempts;
}

async function isIndexingStillActive(documentId: string): Promise<boolean> {
  const doc = await getDocument(documentId);
  if (!doc) return false;
  return isDocumentIndexingActive(doc.status);
}

async function processJob(job: Job<JobData>) {
  const jobName = job.name;
  const documentId = (job.data as TextJobData).documentId;

  const doc = await getDocument(documentId);

  if (!doc) {
    if (jobName === 'knowledge-index-text') {
      await unlink((job.data as TextJobData).filePath).catch(() => {});
    }
    console.warn(`Skipping stale job: Knowledge document ${documentId} no longer exists`);
    return;
  }

  if (doc.status === 'completed') {
    if (jobName === 'knowledge-index-text') {
      await unlink((job.data as TextJobData).filePath).catch(() => {});
    }
    return;
  }

  if (doc.status === 'cancelled') {
    if (jobName === 'knowledge-index-text') {
      await unlink((job.data as TextJobData).filePath).catch(() => {});
    }
    return;
  }

  if (jobName === 'knowledge-index-text') {
    const tData = job.data as TextJobData;
    const filePath = tData.filePath;
    try { await access(filePath); } catch {
      await markFailed(documentId, `Temp file not found: ${filePath}`);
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
      await insertChunks(documentId, chunks);
      if (!(await isIndexingStillActive(documentId))) {
        bm25RemoveDocument(documentId);
        cosineRemoveDocument(documentId);
        await unlink(filePath).catch(() => {});
        return;
      }
      bm25AddDocuments(chunks.map(c => ({ id: `${documentId}:${c.pageNumber}`, content: c.content })));
      cosineAddVectors(chunks.map(c => ({ id: `${documentId}:${c.pageNumber}`, embedding: c.embedding })));
      await markCompleted(documentId);
      await unlink(filePath).catch(() => {});
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      bm25RemoveDocument(documentId);
      cosineRemoveDocument(documentId);
      const attempts = job.opts.attempts ?? 1;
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
      const chunks = await indexImage(documentId, iData.groupId, iData.pageCount);
      if (!(await isIndexingStillActive(documentId))) {
        bm25RemoveDocument(documentId);
        cosineRemoveDocument(documentId);
        return;
      }
      await setPageCount(documentId, chunks.length);
      await insertChunks(documentId, chunks.map(c => ({
        pageNumber: c.pageNumber,
        content: c.content,
        embedding: c.embedding,
        textOssKey: c.textOssKey,
        imageOssKey: c.imageOssKey,
      })));
      if (!(await isIndexingStillActive(documentId))) {
        bm25RemoveDocument(documentId);
        cosineRemoveDocument(documentId);
        return;
      }
      bm25AddDocuments(chunks.map(c => ({ id: `${documentId}:${c.pageNumber}`, content: c.content })));
      cosineAddVectors(chunks.map(c => ({ id: `${documentId}:${c.pageNumber}`, embedding: c.embedding })));
      await markCompleted(documentId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      bm25RemoveDocument(documentId);
      cosineRemoveDocument(documentId);
      if (isFinalJobAttempt(job) && (await isIndexingStillActive(documentId))) {
        await markFailed(documentId, message);
      }
      throw err;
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
      if (!(await isIndexingStillActive(documentId))) return;
      await markFailed(documentId, message);
      if (job.name === 'knowledge-index-text') {
        await unlink((job.data as TextJobData).filePath).catch(() => {});
      }
    })().catch((markErr) => {
      console.error(`Failed to mark knowledge document ${job.id} as failed:`, markErr);
    });
  });
  return worker;
}
