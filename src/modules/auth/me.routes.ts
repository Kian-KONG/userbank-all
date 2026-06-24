import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { env } from '../../config/env.js';
import { CHAT_MODELS } from '../../config/chat-models.js';
import { isFileUploadDisabled } from '../../config/restricted-orgs.js';
import { isChatModelLabEnabled } from '../../plugins/db/seed-manifest.js';

export async function meRoutes(app: FastifyInstance) {
  app.get('/me', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    if (!user.orgId) {
      return reply.status(403).send({ error: 'Organization context is required' });
    }

    const canAccessChatModelLab = await isChatModelLabEnabled(user.orgId, user.accessMode);

    return reply.send({
      orgId: user.orgId,
      canUploadFiles: !(await isFileUploadDisabled(user.orgId)),
      canEditSystemPrompt: user.accessMode === 'all',
      canAccessChatModelLab,
      canSwitchChatModel: canAccessChatModelLab,
      chatModels: canAccessChatModelLab ? [...CHAT_MODELS] : [],
      defaultLlmApiUrl: env.LLM_API_URL,
    });
  });
}
