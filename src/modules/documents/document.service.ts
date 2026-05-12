import { randomUUID } from 'node:crypto';
import { db, documents } from '../../plugins/db.js';
import { indexingQueue } from '../../plugins/queue.js';
import { eq } from 'drizzle-orm';

export interface UploadResult {
  taskId: string;
  message: string;
}

export interface StatusResult {
  taskId: string;
  status: string;
  filename: string;
  chunksCount: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export async function uploadDocument(filename: string, filePath: string): Promise<UploadResult> {
  const documentId = randomUUID();
  const now = new Date().toISOString();

  await indexingQueue.add('index-document', { documentId, filename, filePath }, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
  });

  await db.insert(documents).values({
    id: documentId,
    filename,
    status: 'pending',
    createdAt: now,
  });

  return { taskId: documentId, message: 'Document queued for indexing' };
}

export async function getTaskStatus(taskId: string): Promise<StatusResult | null> {
  const doc = db.select().from(documents).where(eq(documents.id, taskId)).get();
  if (!doc) return null;

  return {
    taskId: doc.id,
    status: doc.status,
    filename: doc.filename,
    chunksCount: doc.chunksCount,
    errorMessage: doc.errorMessage,
    createdAt: doc.createdAt,
  };
}
