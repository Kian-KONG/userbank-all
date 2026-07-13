import type { FastifyInstance, FastifyBaseLogger, FastifyReply } from 'fastify';
import {
  isDocumentDeleted,
  canViewKnowledgeAuditEvents,
} from './document-access.js';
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
  retryDocumentIndexing,
  isRetryableImageDocument,
  getImageDocumentIndexProgress,
  type KnowledgeManageOptions,
} from './document.service.js';
import {
  getDocumentPageFullText,
  getPageImageUrl,
  getPageImage,
  hasPageImage,
  deleteDocumentFiles,
} from './indexer/oss-storage.js';
import {
  storeDocumentSource,
  storeTextSource,
  type TextSourceExtension,
} from './indexer/document-source-storage.js';
import { hashFileContent } from './content-hash.js';
import { findDuplicateUpload } from './document-dedup.js';
import {
  detectDocumentFormat,
  type DocumentSourceFormat,
} from './indexer/document-format.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { requireOrgId, requireFileUpload, hasGroupAccess } from '../auth/guards.js';
import {
  isKnowledgeWriter,
  loadSeedManifest,
  resolveOrgProfileForOrgAsync,
} from '../../plugins/db/seed-manifest.js';
import { getQueue } from '../../plugins/queue.js';
import { KNOWLEDGE_INDEX_JOB_OPTIONS, enqueueImageDocumentJob } from './queue/knowledge-jobs.js';
import { db } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { knowledgeDocuments } from './db/schema.js';
import {
  listKnowledgeAuditEvents,
  recordKnowledgeAuditEvent,
} from './audit.service.js';

const TEXT_UPLOAD_EXTENSIONS = new Set(['txt', 'md', 'html', 'htm', 'csv', 'json']);
const MAX_TEXT_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_DOCUMENT_UPLOAD_BYTES = 100 * 1024 * 1024;
const MAX_DOCUMENT_BATCH_FILES = 20;

type DuplicateSkipReason = 'completed' | 'in_progress';

function duplicateUploadMessage(reason: DuplicateSkipReason): string {
  return reason === 'completed'
    ? 'Identical file already indexed; skipped.'
    : 'Identical file is already being processed; skipped.';
}

function buildSkippedUpload(
  filename: string,
  taskId: string,
  reason: DuplicateSkipReason,
) {
  return {
    filename,
    taskId,
    reason,
    message: duplicateUploadMessage(reason),
  };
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
  if (!doc || isDocumentDeleted(doc)) {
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

async function resolveKnowledgeManageContext(orgId: string, userSub: string): Promise<KnowledgeManageOptions> {
  const manifest = await loadSeedManifest();
  const profile = await resolveOrgProfileForOrgAsync(orgId, manifest);
  return {
    canManageOrgKnowledge: isKnowledgeWriter(profile, userSub, manifest),
  };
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

    const ext = (data.filename.split('.').pop() || 'bin').toLowerCase();
    const buffer = await data.toBuffer();
    if (buffer.length > MAX_TEXT_UPLOAD_BYTES) {
      return reply.status(413).send({
        error: `File too large. Maximum size is ${MAX_TEXT_UPLOAD_BYTES / (1024 * 1024)} MB.`,
      });
    }

    const contentHash = hashFileContent(buffer);
    const duplicate = await findDuplicateUpload({
      groupId: orgId,
      userId: null,
      contentHash,
      sourceType: 'text',
    });
    if (duplicate) {
      await recordKnowledgeAuditEvent({
        groupId: orgId,
        actorUserId: user.sub,
        documentId: duplicate.document.id,
        action: 'upload_skipped',
        filename: data.filename,
        sourceType: 'text',
        metadata: { reason: duplicate.reason },
      });
      return reply.send({
        taskId: duplicate.document.id,
        skipped: true,
        reason: duplicate.reason,
        message: duplicateUploadMessage(duplicate.reason),
      });
    }

    let docId: string | null = null;
    try {
      docId = await createDocument(data.filename, 'text', orgId, null, buffer.length, contentHash);
      await storeTextSource(orgId, docId, buffer, ext as TextSourceExtension);
      await getQueue('knowledge').add('knowledge-index-text', {
        documentId: docId,
        groupId: orgId,
        useStoredSource: true,
        fileExt: ext,
      }, KNOWLEDGE_INDEX_JOB_OPTIONS);
      await recordKnowledgeAuditEvent({
        groupId: orgId,
        actorUserId: user.sub,
        documentId: docId,
        action: 'upload',
        filename: data.filename,
        sourceType: 'text',
      });
      return reply.send({ taskId: docId, message: 'Document queued for text indexing' });
    } catch (err) {
      if (docId) {
        await deleteDocumentFiles(orgId, docId).catch(() => {});
        await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, docId)).catch(() => {});
      }
      throw err;
    }
  });

  // ─── Document Upload (PDF → server-side render + index) ──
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

      const format = detectDocumentFormat(filename, part.mimetype);
      if (!format) {
        rejected.push({
          filename,
          error: 'Unsupported file type. Upload PDF only.',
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
    const skipped: Array<{
      filename: string;
      taskId: string;
      reason: DuplicateSkipReason;
      message: string;
    }> = [];

    for (const upload of pendingUploads) {
      const contentHash = hashFileContent(upload.buffer);
      const duplicate = await findDuplicateUpload({
        groupId: orgId,
        userId: null,
        contentHash,
        sourceType: 'image',
      });
      if (duplicate) {
        skipped.push(buildSkippedUpload(
          upload.filename,
          duplicate.document.id,
          duplicate.reason,
        ));
        await recordKnowledgeAuditEvent({
          groupId: orgId,
          actorUserId: user.sub,
          documentId: duplicate.document.id,
          action: 'upload_skipped',
          filename: upload.filename,
          sourceType: 'image',
          metadata: { reason: duplicate.reason },
        });
        continue;
      }

      let docId: string | null = null;

      try {
        docId = await createDocument(
          upload.filename,
          'image',
          orgId,
          null,
          upload.buffer.length,
          contentHash,
        );
        await storeDocumentSource(orgId, docId, upload.buffer, upload.format);
        await enqueueImageDocumentJob({
          documentId: docId,
          groupId: orgId,
          format: upload.format,
          useStoredSource: true,
        });
        tasks.push({
          taskId: docId,
          filename: upload.filename,
          message: 'Document queued for rendering and indexing',
        });
        await recordKnowledgeAuditEvent({
          groupId: orgId,
          actorUserId: user.sub,
          documentId: docId,
          action: 'upload',
          filename: upload.filename,
          sourceType: 'image',
        });
      } catch (err) {
        if (docId) {
          await deleteDocumentFiles(orgId, docId).catch(() => {});
          await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, docId)).catch(() => {});
        }
        rejected.push({
          filename: upload.filename,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    if (tasks.length === 0 && skipped.length === 0) {
      return replyUploadFailure(reply, new Error(rejected.map(r => r.error).join('; ')), request.log, 'document-upload');
    }

    return reply.send({ tasks, rejected, skipped });
  });

  // ─── Status ───────────────────────────────────────────────────
  app.get('/documents/status/:taskId', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(taskId);
    if (!doc || isDocumentDeleted(doc)) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });
    if (!isDocumentVisibleToUser(doc, user.sub)) return reply.status(403).send({ error: 'Not authorized' });

    const progress = await getImageDocumentIndexProgress(doc);

    const expectedPageCount = progress?.expectedPageCount ?? doc.expectedPageCount ?? doc.pageCount;

    return reply.send({
      taskId: doc.id,
      status: doc.status,
      filename: doc.filename,
      pageCount: expectedPageCount ?? doc.pageCount,
      expectedPageCount: expectedPageCount ?? undefined,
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
    if (!doc || isDocumentDeleted(doc)) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });
    if (!isDocumentVisibleToUser(doc, user.sub)) return reply.status(403).send({ error: 'Not authorized' });
    if (!isRetryableImageDocument(doc)) {
      return reply.status(409).send({ error: 'Document is not retryable (must be a failed or partial image document)' });
    }
    const manage = await resolveKnowledgeManageContext(orgId, user.sub);
    if (!canUserRetryDocument(doc, user.sub, manage)) {
      return reply.status(403).send({ error: 'Only a knowledge writer or the uploader can retry this document' });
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

    await recordKnowledgeAuditEvent({
      groupId: orgId,
      actorUserId: user.sub,
      documentId: id,
      action: 'retry',
      filename: doc.filename,
      sourceType: doc.sourceType,
    });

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

  // ─── Audit events (writers only) ──────────────────────────────
  app.get('/documents/audit-events', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const manage = await resolveKnowledgeManageContext(orgId, user.sub);
    if (!canViewKnowledgeAuditEvents(manage)) {
      return reply.status(403).send({ error: 'Only knowledge writers can view audit history' });
    }

    const query = request.query as { limit?: string; cursor?: string };
    const limit = query.limit ? Number.parseInt(query.limit, 10) : 50;
    const events = await listKnowledgeAuditEvents({
      groupId: orgId,
      limit: Number.isFinite(limit) ? limit : 50,
      cursor: query.cursor ?? null,
    });
    return reply.send({ events });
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
    const manage = await resolveKnowledgeManageContext(orgId, user.sub);
    if (!canUserDeleteDocument(doc, user.sub, manage)) {
      return reply.status(403).send({ error: 'Only knowledge writers can modify this document' });
    }

    const body = request.body as { content?: string };
    const content = body.content?.trim();
    if (!content) return reply.status(400).send({ error: 'content is required' });

    const pageNum = parseInt(page, 10);
    const result = await updatePageContent(id, pageNum, content, doc.groupId);
    if (!result) return reply.status(404).send({ error: 'Page not found' });

    await recordKnowledgeAuditEvent({
      groupId: orgId,
      actorUserId: user.sub,
      documentId: id,
      action: 'page_update',
      filename: doc.filename,
      sourceType: doc.sourceType,
      metadata: { pageNumber: pageNum },
    });

    return reply.send(result);
  });

  // ─── Cancel indexing ──────────────────────────────────────────
  app.post('/documents/:id/cancel', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!doc || isDocumentDeleted(doc)) return reply.status(404).send({ error: 'Document not found' });
    if (!hasGroupAccess(doc.groupId, orgId)) return reply.status(403).send({ error: 'Not authorized' });
    if (!isDocumentVisibleToUser(doc, user.sub)) return reply.status(403).send({ error: 'Not authorized' });
    const cancelManage = await resolveKnowledgeManageContext(orgId, user.sub);
    if (!canUserCancelDocument(doc, user.sub, cancelManage)) {
      return reply.status(409).send({ error: 'Document is not being indexed or cannot be cancelled' });
    }

    const cancelled = await cancelDocumentIndexing(id);
    if (!cancelled) return reply.status(409).send({ error: 'Document is not being indexed or cannot be cancelled' });

    await recordKnowledgeAuditEvent({
      groupId: orgId,
      actorUserId: user.sub,
      documentId: id,
      action: 'cancel',
      filename: doc.filename,
      sourceType: doc.sourceType,
    });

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
    const deleteManage = await resolveKnowledgeManageContext(orgId, user.sub);
    if (!canUserDeleteDocument(doc, user.sub, deleteManage)) {
      return reply.status(403).send({ error: 'Only knowledge writers can delete this document' });
    }

    const deleted = await deleteDocument(id, user.sub);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });

    await recordKnowledgeAuditEvent({
      groupId: orgId,
      actorUserId: user.sub,
      documentId: id,
      action: 'delete',
      filename: doc.filename,
      sourceType: doc.sourceType,
    });

    return reply.status(204).send();
  });
}
