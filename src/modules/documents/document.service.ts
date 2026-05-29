import { randomUUID } from 'node:crypto';
import { db, documents, tasks } from '../../plugins/db.js';
import { getQueue } from '../../plugins/queue.js';
import { eq, inArray, or, isNull } from 'drizzle-orm';
import { deleteMarkdown } from '../indexing/storage.client.js';
import { deleteDocumentVectors } from '../indexing/vectorStore.client.js';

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
  size: number;
  mimeType: string | null;
  createdAt: string;
}

export interface DocumentRow {
  id: string;
  filename: string;
  status: string;
  chunksCount: number | null;
  storagePath: string | null;
  errorMessage: string | null;
  size: number;
  mimeType: string | null;
  groupId: string | null;
  createdAt: string;
}

export async function listDocuments(groupIds?: string[]): Promise<DocumentRow[]> {
  if (groupIds && groupIds.length > 0) {
    return await db.select().from(documents)
      .where(or(inArray(documents.groupId, groupIds), isNull(documents.groupId)))
      .orderBy(documents.createdAt) as DocumentRow[];
  }
  return await db.select().from(documents) as DocumentRow[];
}

export async function deleteDocument(id: string): Promise<boolean> {
  const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  if (!doc) return false;

  await deleteDocumentVectors(id).catch(() => {});

  await db.transaction(async (tx) => {
    await tx.delete(tasks).where(eq(tasks.documentId, id));
    await tx.delete(documents).where(eq(documents.id, id));
  });

  if (doc.storagePath) {
    await deleteMarkdown(id).catch(() => {});
  }

  return true;
}

export async function getDocumentById(id: string): Promise<DocumentRow | null> {
  const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  return (doc ?? null) as DocumentRow | null;
}

export async function uploadDocument(filename: string, filePath: string, groupId?: string | null, size?: number, mimeType?: string): Promise<UploadResult> {
  const documentId = randomUUID();
  const now = new Date().toISOString();

  await db.insert(documents).values({
    id: documentId,
    filename,
    status: 'pending',
    size: size ?? 0,
    mimeType: mimeType ?? null,
    groupId: groupId ?? null,
    createdAt: now,
  });

  await getQueue().add('index-document', { documentId, filename, filePath }, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
  });

  return { taskId: documentId, message: 'Document queued for indexing' };
}

export async function getTaskStatus(taskId: string): Promise<StatusResult | null> {
  const [doc] = await db.select().from(documents).where(eq(documents.id, taskId)).limit(1);
  if (!doc) return null;

  return {
    taskId: doc.id,
    status: doc.status,
    filename: doc.filename,
    chunksCount: doc.chunksCount,
    errorMessage: doc.errorMessage,
    size: doc.size ?? 0,
    mimeType: doc.mimeType ?? null,
    createdAt: doc.createdAt,
  };
}
