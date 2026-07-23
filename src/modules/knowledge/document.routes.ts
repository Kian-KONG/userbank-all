import type { FastifyInstance } from 'fastify';
import {
  isDocumentDeleted,
  canViewKnowledgeAuditEvents,
} from './document-access.js';
import {
  listDocuments,
  getDocument,
  getDocumentPages,
  deleteDocument,
  isDocumentVisibleToUser,
  canUserDeleteDocument,
  type KnowledgeManageOptions,
} from './document.service.js';
import {
  getDocumentPageFullText,
  getPageImageUrl,
  getPageImage,
  hasPageImage,
} from './indexer/oss-storage.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { requireOrgId, hasGroupAccess } from '../auth/guards.js';
import { env } from '../../config/env.js';
import {
  isKnowledgeWriter,
  loadSeedManifest,
  resolveOrgProfileForOrgAsync,
} from '../../plugins/db/seed-manifest.js';
import {
  listKnowledgeAuditEvents,
  recordKnowledgeAuditEvent,
} from './audit.service.js';

const knowledgeUploadDisabled = {
  error: 'Knowledge upload is disabled on this deployment. Upload via SSH to userbank-rag.',
  code: 'knowledge_upload_disabled',
};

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

async function resolveKnowledgeManageContext(orgId: string, userSub: string): Promise<KnowledgeManageOptions> {
  const manifest = await loadSeedManifest();
  const profile = await resolveOrgProfileForOrgAsync(orgId, manifest);
  return {
    canManageOrgKnowledge: isKnowledgeWriter(profile, userSub, manifest),
  };
}

export async function knowledgeDocumentRoutes(app: FastifyInstance) {
  // Upload / index mutate paths stay registered as 410 so old clients get a clear signal.
  for (const path of [
    '/documents/upload/text',
    '/documents/upload/document',
    '/documents/:id/retry',
    '/documents/:id/cancel',
  ]) {
    app.post(path, { preHandler: [logtoMiddleware] }, async (_request, reply) => {
      return reply.status(410).send(knowledgeUploadDisabled);
    });
  }

  app.put('/documents/:id/pages/:page', { preHandler: [logtoMiddleware] }, async (_request, reply) => {
    return reply.status(410).send(knowledgeUploadDisabled);
  });

  app.get('/documents/status/:taskId', { preHandler: [logtoMiddleware] }, async (_request, reply) => {
    return reply.status(410).send(knowledgeUploadDisabled);
  });

  app.get('/search-index/health', { preHandler: [logtoMiddleware] }, async (_request, reply) => {
    return reply.send({
      status: env.RAG_SERVICE_URL ? 'delegated' : 'disabled',
      detail: 'Local hybrid search removed; use userbank-rag when RAG_SERVICE_URL is set.',
    });
  });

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

  app.get('/documents', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    return reply.send(await listDocuments(orgId));
  });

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

  app.get('/documents/:id/pages/:page', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;

    const pageNum = parseInt(page, 10);
    const pages = await getDocumentPages(id);
    const pageData = pages.find((p) => p.pageNumber === pageNum);
    if (!pageData) return reply.status(404).send({ error: 'Page not found' });
    return reply.send(pageData);
  });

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

  app.get('/documents/:id/pages/:page/image-url', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id, page } = request.params as { id: string; page: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;

    const pageNum = parseInt(page, 10);
    const exists = await hasPageImage(doc.groupId, id, pageNum);
    if (!exists) return reply.status(404).send({ error: 'Page image not found' });

    const url = await getPageImageUrl(doc.groupId, id, pageNum);
    return reply.send({ url, proxy: !url });
  });

  app.delete('/documents/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const doc = await getDocument(id);
    if (!assertDocumentAccess(doc, orgId, user.sub, reply)) return;

    const manage = await resolveKnowledgeManageContext(orgId, user.sub);
    if (!canUserDeleteDocument(doc, user.sub, manage)) {
      return reply.status(403).send({ error: 'Not authorized to delete this document' });
    }

    const deleted = await deleteDocument(id, user.sub);
    if (!deleted) return reply.status(404).send({ error: 'Document not found' });

    await recordKnowledgeAuditEvent({
      groupId: orgId,
      documentId: id,
      actorUserId: user.sub,
      action: 'delete',
      filename: doc.filename,
    }).catch(() => {});

    return reply.status(204).send();
  });
}
