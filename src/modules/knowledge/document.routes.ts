import type { FastifyInstance, FastifyBaseLogger, FastifyReply } from 'fastify';
import {
  listDocuments,
  getDocument,
  getDocumentPages,
  deleteDocument,
  createDocument,
  updatePageContent,
  isDocumentVisibleToUser,
  canUserDeleteDocument,
  canUserRetryDocument,
  canUserCancelDocument,
  cancelDocumentIndexing,
  isLegacyOrphanDocument,
  retryDocumentIndexing,
  isRetryableImageDocument,
  getImageDocumentIndexProgress,
} from './document.service.js';
import {
  uploadPageImage,
  getDocumentPageFullText,
  getPageImageUrl,
  getPageImage,
  hasPageImage,
  deleteDocumentFiles,
} from './indexer/oss-storage.js';
import {
  detectDocumentFormat,
  isLegacyPptFilename,
  type DocumentSourceFormat,
} from './indexer/document-renderer.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { requireOrgId, requireFileUpload, hasGroupAccess } from '../auth/guards.js';
import { getQueue } from '../../plugins/queue.js';
import { IMAGE_INDEX_JOB_OPTIONS } from './queue/knowledge-jobs.js';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { db } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { knowledgeDocuments } from './db/schema.js';

const TEXT_UPLOAD_EXTENSIONS = new Set(['txt', 'md', 'html', 'htm', 'csv', 'json']);
const MAX_TEXT_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_DOCUMENT_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_DOCUMENT_BATCH_FILES = 20;
const MAX_IMAGE_PAGES = 100;
const MAX_IMAGE_PAGE_BYTES = 10 * 1024 * 1024;
const PAGE_FIELD_RE = /^page_(\d+)$/;

type ParsedPageFile = { pageNumber: number; buffer: Buffer };

function parseAndSortPageFiles(
  pageFiles: Array<{ name: string; buffer: Buffer }>,
): { pages: ParsedPageFile[] } | { error: string } {
  const pages: ParsedPageFile[] = [];

  for (const pf of pageFiles) {
    const match = PAGE_FIELD_RE.exec(pf.name);
    if (!match) {
      return { error: `Invalid page field name "${pf.name}". Expected format page_NNN (e.g. page_001)` };
    }
    pages.push({ pageNumber: parseInt(match[1], 10), buffer: pf.buffer });
  }

  pages.sort((a, b) => a.pageNumber - b.pageNumber);

  for (let i = 0; i < pages.length; i++) {
    if (pages[i].pageNumber !== i + 1) {
      return {
        error: `Page numbers must be contiguous starting from 1. Expected page_${String(i + 1).padStart(3, '0')}, got page_${String(pages[i].pageNumber).padStart(3, '0')}`,
      };
    }
  }

  return { pages };
}

function isPdfUpload(filename: string, mimeType?: string): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return ext === 'pdf' || mimeType === 'application/pdf';
}

function isAllowedTextUpload(filename: string, mimeType?: string): boolean {
  if (isPdfUpload(filename, mimeType)) return false;
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_UPLOAD_EXTENSIONS.has(ext);
}

function assertDocumentAccess(
  doc: Awaited<ReturnType<typeof getDocument>>,
  orgId: string,
  userSub: string,
  reply: { status: (code: number) => { send: (body: unknown) => unknown } },
): doc is NonNullable<typeof doc> {
  if (!doc) {
    reply.status(404).send({ error: 'Document not found' });
    return false;
  }
  if (!hasGroupAccess(doc.groupId, orgId)) {
    reply.status(403).send({ error: 'Not authorized' });
    return false;
  }
  if (!isDocumentVisibleToUser(doc, userSub)) {
    reply.status(403).send({ error: 'Not authorized' });
    return false;
  }
  return true;
}

function isStorageUploadError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('store page')
    || lower.includes('object storage')
    || lower.includes('accessdenied')
    || lower.includes('nosuchbucket')
    || lower.includes('eacces')
    || lower.includes('enospc');
}

function replyUploadFailure(
  reply: FastifyReply,
  err: unknown,
  log: FastifyBaseLogger,
  context: string,
): ReturnType<FastifyReply['send']> {
  const message = err instanceof Error ? err.message : String(err);
  const code = typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code?: string }).code ?? '')
    : '';

  log.error({ err, code, context }, 'Knowledge upload failed');

  if (code === 'FST_REQ_FILE_TOO_LARGE' || code === 'FST_PARTS_LIMIT' || code === 'FST_FILES_LIMIT') {
    return reply.status(413).send({ error: 'Uploaded file exceeds the size limit.' });
  }

  if (isStorageUploadError(message)) {
    return reply.status(502).send({
      error: 'Failed to store uploaded pages. Check object storage configuration.',
      cause: message,
    });
  }

  if (message.toLowerCase().includes('redis') || message.toLowerCase().includes('bullmq')) {
    return reply.status(503).send({
      error: 'Upload queue is temporarily unavailable. Please try again.',
      cause: message,
    });
  }

  return reply.status(500).send({
    error: 'Image upload failed. Please try again.',
    cause: message,
  });
}

export async function knowledgeDocumentRoutes(app: FastifyInstance) {
  // ─── Text Upload ──────────────────────────────────────────────
  app.post('/documents/upload/text', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = await requireFileUpload(user, reply);
    if (!orgId) return;

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    if (!isAllowedTextUpload(data.filename, data.mimetype)) {
      if (isPdfUpload(data.filename, data.mimetype)) {
        return reply.status(400).send({ error: 'PDF files must be uploaded via Image Entry (document upload)' });
      }
      return reply.status(400).send({ error: 'Unsupported file type for text upload' });
    }

    const ext = data.filename.split('.').pop() || 'bin';
    const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    if (buffer.length > MAX_TEXT_UPLOAD_BYTES) {
      return reply.status(413).send({
        error: `File too large. Maximum size is ${MAX_TEXT_UPLOAD_BYTES / (1024 * 1024)} MB.`,
      });
    }
    await writeFile(tmpFile, buffer);

    let docId: string | null = null;
    try {
      docId = await createDocument(data.filename, 'text', orgId, user.sub, buffer.length);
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
      if (docId) {
        await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, docId)).catch(() => {});
      }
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
      if (part.type === 'file') {
        const buf = await part.toBuffer();
        if (PAGE_FIELD_RE.test(part.fieldname)) {
          pageFiles.push({ name: part.fieldname, buffer: buf });
        }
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

    const parsed = parseAndSortPageFiles(pageFiles);
    if ('error' in parsed) {
      return reply.status(400).send({ error: parsed.error });
    }

    const { pages } = parsed;
    if (pages.length > MAX_IMAGE_PAGES) {
      return reply.status(400).send({
        error: `Maximum ${MAX_IMAGE_PAGES} pages allowed. Received ${pages.length}.`,
      });
    }

    for (const pf of pages) {
      if (pf.buffer.length > MAX_IMAGE_PAGE_BYTES) {
        return reply.status(413).send({
          error: `Page ${pf.pageNumber} exceeds maximum size of ${MAX_IMAGE_PAGE_BYTES / (1024 * 1024)} MB.`,
        });
      }
    }

    if (!pageCount) pageCount = pages.length;
    if (pageCount !== pages.length) {
      return reply.status(400).send({
        error: `pageCount (${pageCount}) does not match uploaded pages (${pages.length})`,
      });
    }

    let docId: string | null = null;
    try {
      docId = await createDocument(
        filename,
        'image',
        orgId,
        user.sub,
        pages.reduce((sum, f) => sum + f.buffer.length, 0),
      );

      for (const pf of pages) {
        await uploadPageImage(orgId, docId, pf.pageNumber, pf.buffer);
      }

      await getQueue('knowledge').add('knowledge-index-image', {
        documentId: docId,
        groupId: orgId,
        pageCount,
      }, IMAGE_INDEX_JOB_OPTIONS);

      return reply.send({ taskId: docId, message: 'Document queued for image indexing' });
    } catch (err) {
      if (docId) {
        await deleteDocumentFiles(orgId, docId).catch(() => {});
        await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, docId)).catch(() => {});
      }
      return replyUploadFailure(reply, err, request.log, 'image-upload');
    }
  });

  // ─── Document Upload (PDF/PPTX → server-side render + index) ──
  app.post('/documents/upload/document', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = await requireFileUpload(user, reply);
    if (!orgId) return;

    const parts = request.parts();
    const pendingUploads: Array<{
      filename: string;
      buffer: Buffer;
      format: DocumentSourceFormat;
    }> = [];
    const rejected: Array<{ filename: string; error: string }> = [];

    for await (const part of parts) {
      if (part.type !== 'file') continue;
      if (part.fieldname !== 'file' && part.fieldname !== 'files') continue;

      const filename = part.filename;
      if (!filename) {
        rejected.push({ filename: '(unnamed)', error: 'Missing filename' });
        continue;
      }

      if (isLegacyPptFilename(filename, part.mimetype)) {
        rejected.push({
          filename,
          error: 'Legacy .ppt format is not supported. Save as .pptx and try again.',
        });
        continue;
      }

      const format = detectDocumentFormat(filename, part.mimetype);
      if (!format) {
        rejected.push({
          filename,
          error: 'Unsupported file type. Upload PDF or PowerPoint (.pptx) only.',
        });
        continue;
      }

      const buffer = await part.toBuffer();
      if (buffer.length > MAX_DOCUMENT_UPLOAD_BYTES) {
        rejected.push({
          filename,
          error: `File too large. Maximum size is ${MAX_DOCUMENT_UPLOAD_BYTES / (1024 * 1024)} MB.`,
        });
        continue;
      }

      pendingUploads.push({ filename, buffer, format });
    }

    if (pendingUploads.length === 0) {
      return reply.status(400).send({
        error: rejected.length > 0
          ? rejected.map(r => `${r.filename}: ${r.error}`).join('; ')
          : 'No files uploaded. Use field name "file" or "files".',
        rejected,
      });
    }

    if (pendingUploads.length > MAX_DOCUMENT_BATCH_FILES) {
      return reply.status(400).send({
        error: `Maximum ${MAX_DOCUMENT_BATCH_FILES} files per upload. Received ${pendingUploads.length}.`,
      });
    }

    const tasks: Array<{ taskId: string; filename: string; message: string }> = [];

    for (const upload of pendingUploads) {
      const ext = upload.format === 'pdf' ? 'pdf' : 'pptx';
      const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
      let docId: string | null = null;

      try {
        await writeFile(tmpFile, upload.buffer);
        docId = await createDocument(
          upload.filename,
          'image',
          orgId,
          user.sub,
          upload.buffer.length,
        );
        await getQueue('knowledge').add('knowledge-index-image-document', {
          documentId: docId,
          filePath: tmpFile,
          groupId: orgId,
          format: upload.format,
        }, IMAGE_INDEX_JOB_OPTIONS);
        tasks.push({
          taskId: docId,
          filename: upload.filename,
          message: 'Document queued for rendering and indexing',
        });
      } catch (err) {
        if (docId) {
          await deleteDocumentFiles(orgId, docId).catch(() => {});
          await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, docId)).catch(() => {});
        }
        await unlink(tmpFile).catch(() => {});
        rejected.push({
          filename: upload.filename,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (tasks.length === 0) {
      return replyUploadFailure(reply, new Error(rejected.map(r => r.error).join('; ')), request.log, 'document-upload');
    }

    return reply.send({ tasks, rejected });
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
    if (!isDocumentVisibleToUser(doc, user.sub)) return reply.status(403).send({ error: 'Not authorized' });

    const progress = await getImageDocumentIndexProgress(doc);

    return reply.send({
      taskId: doc.id,
      status: doc.status,
      filename: doc.filename,
      pageCount: doc.pageCount,
      indexedDescPages: progress?.indexedDescPages,
      indexedChunkPages: progress?.indexedChunkPages,
      errorMessage: doc.errorMsg,
    });
  });

  // ─── Retry failed image indexing (resume from vision checkpoints) ──
  app.post('/documents/:id/retry', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });
    if (!isDocumentVisibleToUser(doc, user.sub)) return reply.status(403).send({ error: 'Not authorized' });
    if (!isRetryableImageDocument(doc)) {
      return reply.status(409).send({ error: 'Document is not retryable (must be a failed or partial image document)' });
    }
    if (!canUserRetryDocument(doc, user.sub)) {
      return reply.status(403).send({ error: 'Only the uploader can retry this document' });
    }

    const result = await retryDocumentIndexing(id);
    if (!result.ok) {
      if (result.reason === 'not_found') {
        return reply.status(404).send({ error: 'Document not found' });
      }
      if (result.reason === 'not_retryable') {
        return reply.status(409).send({ error: 'Document is not retryable (must be a failed or partial image document)' });
      }
      return reply.status(409).send({
        error: 'Cannot resume indexing because page images are missing. Please upload the document again.',
      });
    }

    return reply.send({
      taskId: result.taskId,
      status: 'pending',
      pageCount: result.pageCount,
      indexedDescPages: result.indexedDescPages,
      indexedChunkPages: result.indexedChunkPages,
      message: result.indexedChunkPages > 0
        ? `Resuming indexing (${result.indexedChunkPages}/${result.pageCount} pages searchable; continuing from checkpoints)`
        : result.indexedDescPages > 0
          ? `Resuming indexing (${result.indexedDescPages}/${result.pageCount} vision steps saved)`
          : 'Document queued for image indexing',
    });
  });

  // ─── List ─────────────────────────────────────────────────────
  app.get('/documents', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const docs = await listDocuments(orgId, user.sub);
    return reply.send(docs);
  });

  // ─── Detail ───────────────────────────────────────────────────
  app.get('/documents/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;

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
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;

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
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;

    const pageNum = parseInt(page, 10);
    const content = await getDocumentPageFullText(doc, id, pageNum).catch(() => '');
    return reply.send({ content });
  });

  // ─── Page Image (binary PNG, for local storage / authenticated preview) ──
  app.get('/documents/:id/pages/:page/image', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;

    const pageNum = parseInt(page, 10);
    try {
      const buffer = await getPageImage(doc.groupId, id, pageNum);
      return reply
        .header('Content-Type', 'image/png')
        .header('Cache-Control', 'private, max-age=3600')
        .send(buffer);
    } catch {
      return reply.status(404).send({ error: 'Page image not found' });
    }
  });

  // ─── Page Image URL (signed OSS URL) ──────────────────────────
  app.get('/documents/:id/pages/:page/image-url', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;

    const pageNum = parseInt(page, 10);
    const url = await getPageImageUrl(doc.groupId, id, pageNum).catch(() => null);
    const proxy = !url && hasPageImage(doc.groupId, id, pageNum);
    return reply.send({ url, proxy });
  });

  // ─── Update Page Content ───────────────────────────────────────
  app.put('/documents/:id/pages/:page', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;
    if (!canUserDeleteDocument(doc, user.sub)) {
      return reply.status(403).send({ error: 'Only the uploader can modify this document' });
    }

    const body = request.body as { content?: string };
    const content = body.content?.trim();
    if (!content) return reply.status(400).send({ error: 'content is required' });

    const pageNum = parseInt(page, 10);
    const result = await updatePageContent(id, pageNum, content, doc.groupId);
    if (!result) return reply.status(404).send({ error: 'Page not found' });

    return reply.send(result);
  });

  // ─── Cancel indexing ──────────────────────────────────────────
  app.post('/documents/:id/cancel', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });
    if (!isDocumentVisibleToUser(doc, user.sub)) return reply.status(403).send({ error: 'Not authorized' });
    if (!canUserCancelDocument(doc, user.sub)) {
      return reply.status(409).send({ error: 'Document is not being indexed or cannot be cancelled' });
    }

    const cancelled = await cancelDocumentIndexing(id);
    if (!cancelled) return reply.status(409).send({ error: 'Document is not being indexed or cannot be cancelled' });

    return reply.send({ taskId: id, status: 'cancelled', message: 'Indexing cancelled' });
  });

  app.get('/search-index/health', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const { getKnowledgeIndexHealth } = await import('./index-health.js');
    const health = await getKnowledgeIndexHealth(orgId);
    return reply.send(health);
  });

  // ─── Delete ───────────────────────────────────────────────────
  app.delete('/documents/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;
    if (!canUserDeleteDocument(doc, user.sub)) {
      return reply.status(403).send({ error: 'Only the uploader can delete this document' });
    }
    if (doc.status === 'pending' || doc.status === 'processing') {
      if (!isLegacyOrphanDocument(doc)) {
        return reply.status(409).send({
          error: 'Document is still being indexed. Cancel indexing first, then delete.',
        });
      }
    }

    const deleted = await deleteDocument(id);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });
    return reply.status(204).send();
  });
}
