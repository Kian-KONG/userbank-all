import { Job } from 'bullmq';
import { db, documents, tasks } from '../../plugins/db.js';
import { createWorker } from '../../plugins/queue.js';
import { parseDocument } from './mineru.client.js';
import { splitText } from './splitter.js';
import { embed } from './embedding.client.js';
import { upsertVectors } from './vectorStore.client.js';
import { uploadMarkdown } from './storage.client.js';
import { unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';

interface IndexJobData {
  documentId: string;
  filename: string;
  filePath: string;
}

async function processIndexJob(job: Job<IndexJobData>) {
  const { documentId, filename, filePath } = job.data;

  const doc = db.select().from(documents).where(eq(documents.id, documentId)).get();
  if (!doc) {
    await unlink(filePath).catch(() => {});
    throw new Error(`Document ${documentId} not found — stale job discarded`);
  }

  const taskId = randomUUID();
  const now = new Date().toISOString();

  try {
    await db.insert(tasks).values({
      id: taskId,
      documentId,
      type: 'indexing',
      status: 'processing',
      createdAt: now,
    });

    await db.update(documents).set({ status: 'processing' }).where(eq(documents.id, documentId)).run();

    const parsed = await parseDocument(filePath);

    const storagePath = await uploadMarkdown(documentId, parsed.markdown);

    await db.update(documents).set({ storagePath }).where(eq(documents.id, documentId)).run();

    const chunks = splitText(parsed.text, { chunkSize: 500, chunkOverlap: 50 });

    const texts = chunks.map(c => c.content);
    const vectors = await embed(texts);

    const chunkData = chunks.map(c => ({
      content: c.content,
      index: c.index,
      filename,
    }));

    await upsertVectors(documentId, chunkData, vectors);

    await db.update(documents).set({ status: 'completed' }).where(eq(documents.id, documentId)).run();
    await db.update(tasks).set({ status: 'completed' }).where(eq(tasks.id, taskId)).run();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const attempts = job.opts.attempts ?? 1;
    const made = job.attemptsMade;
    if (made >= attempts) {
      await db.update(documents).set({ status: 'failed', errorMessage: message }).where(eq(documents.id, documentId)).run();
      await db.update(tasks).set({ status: 'failed', errorMessage: message }).where(eq(tasks.id, taskId)).run();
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
