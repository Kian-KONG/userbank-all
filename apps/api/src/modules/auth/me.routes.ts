import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { env } from '../../config/env.js';
import { CHAT_MODELS } from '../../config/chat-models.js';
import { pool } from '../../plugins/db.js';
import {
  canWriteKnowledge,
  isKnowledgeWriter,
  isChatModelLabEnabled,
  isPasswordAdminEnabled,
  loadSeedManifest,
  resolveOrgProfileForOrg,
  resolveOrgProfileForOrgAsync,
} from '../../plugins/db/seed-manifest.js';
import { pickOrgDisplayName } from './org-display-name.js';
import { saveUserAvatar, UserAvatarError } from './user-avatar.js';

export async function meRoutes(app: FastifyInstance) {
  app.get('/me', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    if (!user.orgId) {
      return reply.status(403).send({ error: 'Organization context is required' });
    }

    const manifest = await loadSeedManifest();
    const profile = await resolveOrgProfileForOrgAsync(user.orgId, manifest);

    // Model Lab is user-scoped (manifest chatModelLabUsers / env); not org-default.
    const canAccessChatModelLab = await isChatModelLabEnabled(user.sub, user.accessMode);
    const canResetOrgPasswords = await isPasswordAdminEnabled(user.sub, user.accessMode);

    const canManageOrgKnowledge = isKnowledgeWriter(profile, user.sub, manifest);

    // Knowledge library browsing is independent of upload permission.
    // `features.knowledgeLibrary` is kept for older web clients that gate
    // route access separately from upload controls.
    const canAccessKnowledgeLibrary = true;

    const orgName = pickOrgDisplayName({
      seedLabel: profile.label,
      logtoName: await loadOrganizationName(user.orgId),
    });

    return reply.send({
      orgId: user.orgId,
      canUploadFiles: env.KNOWLEDGE_UPLOAD_ENABLED
        ? await canWriteKnowledge(user.orgId, user.sub)
        : false,
      orgFileUploadEnabled: env.KNOWLEDGE_UPLOAD_ENABLED ? profile.fileUpload : false,
      canManageOrgKnowledge: env.KNOWLEDGE_UPLOAD_ENABLED ? canManageOrgKnowledge : false,
      canAccessKnowledgeLibrary,
      knowledgeUploadDisabledReason: env.KNOWLEDGE_UPLOAD_ENABLED
        ? undefined
        : 'Knowledge upload is temporarily disabled. Content is ingested via SSH to userbank-rag.',
      features: {
        knowledgeLibrary: canAccessKnowledgeLibrary,
      },
      canEditSystemPrompt: user.accessMode === 'all',
      canAccessChatModelLab,
      canResetOrgPasswords,
      canSwitchChatModel: canAccessChatModelLab,
      chatModels: [...CHAT_MODELS],
      defaultLlmApiUrl: env.LLM_API_URL,
      orgName,
    });
  });

  app.get('/me/organizations', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const manifest = await loadSeedManifest();
    const orgs = await listUserOrganizations(user.sub);
    return reply.send({
      organizations: orgs.map((org) => ({
        id: org.id,
        name: pickOrgDisplayName({
          seedLabel: resolveOrgProfileForOrg(org.id, manifest).label,
          logtoName: org.name,
        }),
      })),
    });
  });

  app.post('/me/avatar', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    let data: Awaited<ReturnType<typeof request.file>>;
    try {
      data = await request.file();
    } catch (error) {
      request.log.warn({ err: error }, 'Invalid avatar multipart upload');
      return reply.status(400).send({ error: 'No file uploaded' });
    }
    if (!data) {
      return reply.status(400).send({ error: 'No file uploaded' });
    }

    try {
      const buffer = await data.toBuffer();
      const result = await saveUserAvatar({
        userId: user.sub,
        originalFilename: data.filename,
        mimeType: data.mimetype,
        buffer,
      });
      return reply.send(result);
    } catch (error) {
      if (error instanceof UserAvatarError) {
        return reply.status(error.statusCode).send({ error: error.message });
      }
      request.log.error({ err: error }, 'Failed to save user avatar');
      throw error;
    }
  });
}

async function listUserOrganizations(userId: string): Promise<Array<{ id: string; name: string | null }>> {
  const { rows } = await pool.query<{ id: string; name: string | null }>(
    `SELECT o.id, o.name
     FROM member m
     INNER JOIN organization o ON o.id = m."organizationId"
     WHERE m."userId" = $1
     ORDER BY o.name`,
    [userId],
  );
  return rows;
}

async function loadOrganizationName(orgId: string): Promise<string | null> {
  const { rows } = await pool.query<{ name: string | null }>(
    `SELECT name FROM organization WHERE id = $1 LIMIT 1`,
    [orgId],
  );
  return rows[0]?.name ?? null;
}
