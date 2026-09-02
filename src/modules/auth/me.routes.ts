import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { env } from '../../config/env.js';
import { CHAT_MODELS } from '../../config/chat-models.js';
import {
  canWriteKnowledge,
  isKnowledgeWriter,
  isChatModelLabEnabled,
  isPasswordAdminEnabled,
  loadSeedManifest,
  resolveOrgProfileForOrgAsync,
} from '../../plugins/db/seed-manifest.js';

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
      orgName: profile.label ?? null,
    });
  });
}
