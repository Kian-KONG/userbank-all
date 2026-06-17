import { Job } from 'bullmq';
import { db, documents, tasks } from '../../plugins/db.js';
import { createWorker } from '../../plugins/queue.js';
import { parseDocument } from './liteparse.client.js';
import { splitText } from './splitter.js';
import { embed } from './embedding.client.js';
import { deleteDocumentVectors, upsertVectors } from './vectorStore.client.js';
import { deleteMarkdown, uploadMarkdown } from './storage.client.js';
import { unlink, access } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';

interface IndexJobData {
  documentId: string;
  filename: string;
  filePath: string;
}

async function markProcessing(documentId: string, taskId: string, createdAt: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(tasks).values({
      id: taskId,
      documentId,
      type: 'indexing',
      status: 'processing',
      errorMessage: null,
      createdAt,
    });

    await tx.update(documents)
      .set({ status: 'processing', errorMessage: null })
      .where(eq(documents.id, documentId));
  });
}

async function markCompleted(documentId: string, taskId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(documents)
      .set({ status: 'completed', errorMessage: null })
      .where(eq(documents.id, documentId));

    await tx.update(tasks)
      .set({ status: 'completed', errorMessage: null })
      .where(eq(tasks.id, taskId));
  });
}

async function markFailed(documentId: string, taskId: string, message: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(documents)
      .set({ status: 'failed', errorMessage: message })
      .where(eq(documents.id, documentId));

    await tx.update(tasks)
      .set({ status: 'failed', errorMessage: message })
      .where(eq(tasks.id, taskId));
  });
}

async function markDocumentFailed(documentId: string, message: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(tasks).values({
      id: randomUUID(),
      documentId,
      type: 'indexing',
      status: 'failed',
      errorMessage: message,
      createdAt: new Date().toISOString(),
    });
    await tx.update(documents)
      .set({ status: 'failed', errorMessage: message })
      .where(eq(documents.id, documentId));
  });
}

async function cleanupPartialIndex(documentId: string): Promise<void> {
  await Promise.allSettled([
    deleteDocumentVectors(documentId),
    deleteMarkdown(documentId),
  ]);

  await db.update(documents)
    .set({
      storagePath: null,
      chunksCount: 0,
      externalId: null,
    })
    .where(eq(documents.id, documentId));
}

async function processIndexJob(job: Job<IndexJobData>) {
  const { documentId, filename, filePath } = job.data;

  const [doc] = await db.select().from(documents).where(eq(documents.id, documentId)).limit(1);
  if (!doc) {
    await unlink(filePath).catch(() => {});
    console.warn(`Skipping stale job: Document ${documentId} no longer exists`);
    return;
  }

  if (doc.status === 'completed') {
    await unlink(filePath).catch(() => {});
    return;
  }

  try {
    await access(filePath);
  } catch {
    await markDocumentFailed(documentId, `Temp file not found: ${filePath}`);
    return;
  }

  const taskId = randomUUID();
  const now = new Date().toISOString();

  try {
    await markProcessing(documentId, taskId, now);

    const parsed = await parseDocument(filePath);

    const storagePath = await uploadMarkdown(documentId, parsed.markdown, doc.groupId);

    await db.update(documents).set({ storagePath }).where(eq(documents.id, documentId));

    const chunks = splitText(parsed.text, { chunkSize: 500, chunkOverlap: 50 });

    const texts = chunks.map(c => c.content);
    const vectors = await embed(texts);
    if (!vectors) {
      throw new Error('Embedding failed during document indexing');
    }

    const chunkData = chunks.map(c => ({
      content: c.content,
      index: c.index,
      filename,
    }));

    await upsertVectors(documentId, chunkData, vectors);

    await markCompleted(documentId, taskId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await cleanupPartialIndex(documentId);
    const attempts = job.opts.attempts ?? 1;
    const made = job.attemptsMade;
    if (made >= attempts) {
      await markFailed(documentId, taskId, message);
      await unlink(filePath).catch(() => {});
    }
    throw err;
  }

  await unlink(filePath).catch(() => {});
}

export function startIndexingWorker() {
  const worker = createWorker(processIndexJob);
  worker.on('failed', (job, err) => {
    console.error(`Job ${job?.id} failed:`, err?.message ?? String(err));
  });
  return worker;
}
