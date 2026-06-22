import { Job, Worker } from 'bullmq';
import { db } from '../../../plugins/db.js';
import { getRedis } from '../../../plugins/queue.js';
import { eq } from 'drizzle-orm';
import { knowledgeV2Documents } from '../db/schema.js';
import { indexText } from '../indexer/text-indexer.js';
import { indexImage } from '../indexer/image-indexer.js';
import {
  updateDocumentStatus,
  setPageCount,
  insertChunks,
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

async function processJob(job: Job<JobData>) {
  const jobName = job.name;
  const data = job.data as any;

  const rows = await db.select().from(knowledgeV2Documents)
    .where(eq(knowledgeV2Documents.id, data.documentId)).limit(1);
  const doc = rows[0];

  if (!doc) {
    if ((data as TextJobData).filePath) {
      await unlink((data as TextJobData).filePath).catch(() => {});
    }
    console.warn(`Skipping stale job: Knowledge V2 document ${data.documentId} no longer exists`);
    return;
  }

  if (doc.status === 'completed') {
    if ((data as TextJobData).filePath) {
      await unlink((data as TextJobData).filePath).catch(() => {});
    }
    return;
  }

  if (jobName === 'knowledge-index-text') {
    const filePath = (data as TextJobData).filePath;
    try { await access(filePath); } catch {
      await markFailed(data.documentId, `Temp file not found: ${filePath}`);
      return;
    }

    try {
      await markProcessing(data.documentId);
      const chunks = await indexText(data.documentId, filePath, data.groupId);
      await setPageCount(data.documentId, chunks.length);
      await insertChunks(data.documentId, chunks);
      bm25AddDocuments(chunks.map(c => ({ id: `${data.documentId}:${c.pageNumber}`, content: c.content })));
      cosineAddVectors(chunks.map(c => ({ id: `${data.documentId}:${c.pageNumber}`, embedding: c.embedding })));
      await markCompleted(data.documentId);
      await unlink(filePath).catch(() => {});
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      bm25RemoveDocument(data.documentId);
      cosineRemoveDocument(data.documentId);
      const attempts = job.opts.attempts ?? 1;
      if (job.attemptsMade >= attempts) {
        await markFailed(data.documentId, message);
        await unlink(filePath).catch(() => {});
      }
      throw err;
    }
  } else if (jobName === 'knowledge-index-image') {
    try {
      await markProcessing(data.documentId);
      const chunks = await indexImage(data.documentId, data.groupId, data.pageCount);
      await setPageCount(data.documentId, chunks.length);
      await insertChunks(data.documentId, chunks);
      bm25AddDocuments(chunks.map(c => ({ id: `${data.documentId}:${c.pageNumber}`, content: c.content })));
      cosineAddVectors(chunks.map(c => ({ id: `${data.documentId}:${c.pageNumber}`, embedding: c.embedding })));
      await markCompleted(data.documentId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      bm25RemoveDocument(data.documentId);
      cosineRemoveDocument(data.documentId);
      const attempts = job.opts.attempts ?? 1;
      if (job.attemptsMade >= attempts) {
        await markFailed(data.documentId, message);
      }
      throw err;
    }
  }
}

export function startKnowledgeV2Worker() {
  const worker = new Worker('indexing', processJob, {
    connection: getRedis(),
    concurrency: env.INDEXING_CONCURRENCY,
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 50 },
  });
  worker.on('failed', (job, err) => {
    console.error(`Knowledge V2 job ${job?.id} failed:`, err?.message ?? String(err));
  });
  return worker;
}
