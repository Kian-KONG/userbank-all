import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { env } from '../../config/env.js';
import { CHAT_MODELS } from '../../config/chat-models.js';
import {
  canWriteKnowledge,
  isKnowledgeWriter,
  isChatModelLabEnabled,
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

    const canManageOrgKnowledge = isKnowledgeWriter(profile, user.sub);

    return reply.send({
      orgId: user.orgId,
      canUploadFiles: await canWriteKnowledge(user.orgId, user.sub),
      // Raw org open-upload flag (ignores writer allowlist).
      orgFileUploadEnabled: profile.fileUpload,
      canManageOrgKnowledge,
      canEditSystemPrompt: user.accessMode === 'all',
      canAccessChatModelLab,
      canSwitchChatModel: canAccessChatModelLab,
      chatModels: canAccessChatModelLab ? [...CHAT_MODELS] : [],
      defaultLlmApiUrl: env.LLM_API_URL,
    });
  });
}
