import { FastifyInstance } from 'fastify';
import { uploadDocument, getTaskStatus, listDocuments, deleteDocument, getDocumentById } from './document.service.js';
import { db, tasks } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { getRedis } from '../../plugins/queue.js';
import { pool } from '../../plugins/db.js';
import { embed } from '../indexing/embedding.client.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { hasGroupAccess, requireKnowledgeLibrary, requireKnowledgeUpload } from '../auth/guards.js';

export async function documentRoutes(app: FastifyInstance) {
  app.get('/documents', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = await requireKnowledgeLibrary(user, reply);
    if (!orgId) return;
    const docs = await listDocuments(orgId);
    return reply.send(docs);
  });

  app.delete('/documents/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = await requireKnowledgeLibrary(user, reply);
    if (!orgId) return;

    const doc = await getDocumentById(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    if (doc.source === 'seed') {
      return reply.status(403).send({ error: 'Seed documents cannot be deleted' });
    }

    const deleted = await deleteDocument(id);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });
    return reply.status(204).send();
  });

  app.post('/documents/upload', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const ctx = await requireKnowledgeUpload(user, reply);
    if (!ctx) return;
    const orgId = ctx.orgId;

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
      const result = await uploadDocument(data.filename, tmpFile, orgId, size, mimeType);
      return reply.send(result);
    } catch (err) {
      await unlink(tmpFile).catch(() => {});
      throw err;
    }

    // Note: do NOT unlink tmpFile on success — the indexing worker needs it.
    // The worker calls unlink(filePath) after processing (or on final failure).
  });

  app.get('/documents/status/:taskId', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const { user } = request as { user: LogtoUser };
    const orgId = await requireKnowledgeLibrary(user, reply);
    if (!orgId) return;

    const result = await getTaskStatus(taskId);
    if (!result) {
      return reply.status(404).send({ error: 'Task not found' });
    }

    const doc = await getDocumentById(taskId);
    if (!doc) {
      return reply.status(404).send({ error: 'Task not found' });
    }
    if (!hasGroupAccess(doc.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    return reply.send(result);
  });

  // ─── Chunks ───

  app.get('/documents/:id/chunks', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = await requireKnowledgeLibrary(user, reply);
    if (!orgId) return;

    const doc = await getDocumentById(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const q = request.query as { page?: string; pageSize?: string };
    const page = Math.max(1, parseInt(q.page || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(q.pageSize || '10', 10) || 10));

    const [{ count }] = (await pool.query(
      `SELECT COUNT(*)::int AS count FROM document_chunks WHERE document_id = $1`, [id],
    )).rows as Array<{ count: number }>;

    const offset = (page - 1) * pageSize;
    const result = await pool.query(
      `SELECT chunk_index, content FROM document_chunks WHERE document_id = $1 ORDER BY chunk_index LIMIT $2 OFFSET $3`,
      [id, pageSize, offset],
    );

    return reply.send({
      chunks: result.rows.map((r: any) => ({ index: r.chunk_index, content: r.content })),
      total: count,
      page,
      pageSize,
      totalPages: Math.ceil(count / pageSize),
    });
  });

  app.put('/documents/:id/chunks/:chunkIndex', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, chunkIndex } = request.params as { id: string; chunkIndex: string };
    const { user } = request as { user: LogtoUser };
    const ctx = await requireKnowledgeUpload(user, reply);
    if (!ctx) return;
    const orgId = ctx.orgId;

    const doc = await getDocumentById(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const body = request.body as { content?: string };
    const content = body.content?.trim();
    if (!content) return reply.status(400).send({ error: 'content is required' });

    const idx = parseInt(chunkIndex, 10);
    const [chunk] = (await pool.query(
      `SELECT id FROM document_chunks WHERE document_id = $1 AND chunk_index = $2`,
      [id, idx],
    )).rows as any[];
    if (!chunk) return reply.status(404).send({ error: 'Chunk not found' });

    const vectors = await embed([content]);
    if (!vectors) {
      return reply.status(502).send({ error: 'Embedding service is unavailable' });
    }
    const [vector] = vectors;
    await pool.query(
      `UPDATE document_chunks SET content = $1, embedding = $2::vector WHERE document_id = $3 AND chunk_index = $4`,
      [content, JSON.stringify(vector), id, idx],
    );

    return reply.send({ index: idx, content });
  });

  // Diagnostics: trace full pipeline state for a document
  app.get('/documents/diagnostics/:taskId', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const { user } = request as { user: LogtoUser };
    const orgId = await requireKnowledgeLibrary(user, reply);
    if (!orgId) return;

    const doc = await getDocumentById(taskId);
    if (!doc) {
      return reply.status(404).send({ error: 'Document not found', hint: 'Use the ID from POST /documents/upload response (taskId = documentId)' });
    }
    if (!hasGroupAccess(doc.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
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
        parser: doc.status === 'completed' ? 'processed' : doc.status === 'processing' ? 'in progress' : doc.status === 'failed' ? `failed: ${doc.errorMessage}` : 'not started — waiting for indexing worker',
        chunks: doc.chunksCount != null ? `${doc.chunksCount} chunks embedded` : 'not yet chunked',
        vectorStore: doc.status === 'completed' ? 'stored in pgvector' : 'pending',
      },
    });
  });
}
