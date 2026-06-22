import { FastifyInstance } from 'fastify';
import {
  listDocuments,
  getDocument,
  getDocumentPages,
  deleteDocument,
  createDocument,
  updatePageContent,
} from './document.service.js';
import { uploadPageImage, getChunkText, getPageImageUrl } from './indexer/oss-storage.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { requireOrgId, requireFileUpload, hasGroupAccess } from '../auth/guards.js';
import { getQueue } from '../../plugins/queue.js';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';

export async function knowledgeDocumentRoutes(app: FastifyInstance) {
  // ─── Text Upload ──────────────────────────────────────────────
  app.post('/documents/upload/text', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = await requireFileUpload(user, reply);
    if (!orgId) return;

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const ext = data.filename.split('.').pop() || 'bin';
    const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    await writeFile(tmpFile, buffer);

    try {
      const docId = await createDocument(data.filename, 'text', orgId, buffer.length);
      await getQueue('knowledge').add('knowledge-index-text', {
        documentId: docId,
        filePath: tmpFile,
        groupId: orgId,
      }, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      });
      return reply.send({ taskId: docId, message: 'Document queued for text indexing' });
    } catch (err) {
      await unlink(tmpFile).catch(() => {});
      throw err;
    }
  });

  // ─── Image Upload ─────────────────────────────────────────────
  app.post('/documents/upload/image', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = await requireFileUpload(user, reply);
    if (!orgId) return;

    const parts = request.parts();
    const pageFiles: Array<{ name: string; buffer: Buffer }> = [];
    let filename = '';
    let pageCount = 0;

    for await (const part of parts) {
      if (part.type === 'file' && part.filename) {
        const buf = await part.toBuffer();
        pageFiles.push({ name: part.fieldname, buffer: buf });
      } else if (part.type === 'field') {
        if (part.fieldname === 'filename') {
          filename = (part.value as string);
        } else if (part.fieldname === 'pageCount') {
          pageCount = parseInt(part.value as string, 10);
        }
      }
    }

    if (!filename || pageFiles.length === 0) {
      return reply.status(400).send({ error: 'filename and page files required' });
    }

    if (!pageCount) pageCount = pageFiles.length;

    try {
      const docId = await createDocument(filename, 'image', orgId, pageFiles.reduce((sum, f) => sum + f.buffer.length, 0));

      await Promise.all(
        pageFiles.map((pf, i) => uploadPageImage(orgId, docId, i + 1, pf.buffer)),
      );

      await getQueue('knowledge').add('knowledge-index-image', {
        documentId: docId,
        groupId: orgId,
        pageCount,
      }, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      });

      return reply.send({ taskId: docId, message: 'Document queued for image indexing' });
    } catch (err) {
      throw err;
    }
  });

  // ─── Status ───────────────────────────────────────────────────
  app.get('/documents/status/:taskId', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(taskId);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    return reply.send({
      taskId: doc.id,
      status: doc.status,
      filename: doc.filename,
      pageCount: doc.pageCount,
      errorMessage: doc.errorMsg,
    });
  });

  // ─── List ─────────────────────────────────────────────────────
  app.get('/documents', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const docs = await listDocuments(orgId);
    return reply.send(docs);
  });

  // ─── Detail ───────────────────────────────────────────────────
  app.get('/documents/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const pages = await getDocumentPages(id);
    return reply.send({ ...doc, pages });
  });

  // ─── Single Page ──────────────────────────────────────────────
  app.get('/documents/:id/pages/:page', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const pageNum = parseInt(page, 10);
    const pages = await getDocumentPages(id);
    const pageData = pages.find(p => p.pageNumber === pageNum);
    if (!pageData) return reply.status(404).send({ error: 'Page not found' });

    return reply.send(pageData);
  });

  // ─── Page Content (full text from OSS) ─────────────────────────
  app.get('/documents/:id/pages/:page/content', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const pageNum = parseInt(page, 10);
    const content = await getChunkText(doc.groupId, id, pageNum).catch(() => '');
    return reply.send({ content });
  });

  // ─── Page Image URL (signed OSS URL) ──────────────────────────
  app.get('/documents/:id/pages/:page/image-url', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const pageNum = parseInt(page, 10);
    const url = await getPageImageUrl(doc.groupId, id, pageNum).catch(() => null);
    return reply.send({ url });
  });

  // ─── Update Page Content ───────────────────────────────────────
  app.put('/documents/:id/pages/:page', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const body = request.body as { content?: string };
    const content = body.content?.trim();
    if (!content) return reply.status(400).send({ error: 'content is required' });

    const pageNum = parseInt(page, 10);
    const result = await updatePageContent(id, pageNum, content, doc.groupId);
    if (!result) return reply.status(404).send({ error: 'Page not found' });

    return reply.send(result);
  });

  // ─── Delete ───────────────────────────────────────────────────
  app.delete('/documents/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });

    const deleted = await deleteDocument(id);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });
    return reply.status(204).send();
  });
}
