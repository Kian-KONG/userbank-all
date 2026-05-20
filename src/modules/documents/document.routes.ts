import { FastifyInstance } from 'fastify';
import { uploadDocument, getTaskStatus, listDocuments, deleteDocument } from './document.service.js';
import { db, documents, tasks } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { getRedis } from '../../plugins/queue.js';

export async function documentRoutes(app: FastifyInstance) {
  app.get('/documents', async (_request, reply) => {
    const docs = await listDocuments();
    return reply.send(docs);
  });

  app.delete('/documents/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deleteDocument(id);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });
    return reply.status(204).send();
  });

  app.post('/documents/upload', async (request, reply) => {
    const data = await request.file();
    if (!data) {
      return reply.status(400).send({ error: 'No file uploaded' });
    }

    const ext = data.filename.split('.').pop() || 'bin';
    const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    await writeFile(tmpFile, buffer);

    try {
      const size = buffer.length;
      const mimeType = data.mimetype;
      const result = await uploadDocument(data.filename, tmpFile, size, mimeType);
      return reply.send(result);
    } catch (err) {
      await unlink(tmpFile).catch(() => {});
      throw err;
    }

    // Note: do NOT unlink tmpFile on success — the indexing worker needs it.
    // The worker calls unlink(filePath) after processing (or on final failure).
  });

  app.get('/documents/status/:taskId', async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const result = await getTaskStatus(taskId);
    if (!result) {
      return reply.status(404).send({ error: 'Task not found' });
    }
    return reply.send(result);
  });

  // Diagnostics: trace full pipeline state for a document
  app.get('/documents/diagnostics/:taskId', async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const [doc] = await db.select().from(documents).where(eq(documents.id, taskId)).limit(1);

    if (!doc) {
      return reply.status(404).send({ error: 'Document not found', hint: 'Use the ID from POST /documents/upload response (taskId = documentId)' });
    }

    const docTasks = await db.select().from(tasks).where(eq(tasks.documentId, taskId));

    let redisOk = false;
    try { await getRedis().ping(); redisOk = true; } catch { /* */ }

    return reply.send({
      document: {
        id: doc.id,
        filename: doc.filename,
        status: doc.status,
        chunksCount: doc.chunksCount,
        storagePath: doc.storagePath,
        errorMessage: doc.errorMessage,
        createdAt: doc.createdAt,
      },
      tasks: docTasks.map(t => ({
        id: t.id,
        type: t.type,
        status: t.status,
        errorMessage: t.errorMessage,
        createdAt: t.createdAt,
      })),
      pipeline: {
        redis: redisOk ? 'connected' : 'down — indexing worker cannot process jobs',
        mineru: doc.status === 'completed' ? 'processed' : doc.status === 'processing' ? 'in progress' : doc.status === 'failed' ? `failed: ${doc.errorMessage}` : 'not started — waiting for indexing worker',
        chunks: doc.chunksCount != null ? `${doc.chunksCount} chunks embedded` : 'not yet chunked',
        vectorStore: doc.status === 'completed' ? 'stored in pgvector' : 'pending',
      },
    });
  });
}
