import { FastifyInstance } from 'fastify';
import { logtoMiddleware } from './logto.js';
import type { LogtoUser } from './logto.js';
import { CHAT_MODELS } from '../../config/chat-models.js';
import { isChatModelSwitchEnabled, isFileUploadDisabled } from '../../config/restricted-orgs.js';

export async function meRoutes(app: FastifyInstance) {
  app.get('/me', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    if (!user.orgId) {
      return reply.status(403).send({ error: 'Organization context is required' });
    }

    const canSwitchChatModel = await isChatModelSwitchEnabled(user.orgId, user.accessMode);

    return reply.send({
      orgId: user.orgId,
      canUploadFiles: !(await isFileUploadDisabled(user.orgId)),
      canEditSystemPrompt: user.accessMode === 'all',
      canSwitchChatModel,
      chatModels: canSwitchChatModel ? [...CHAT_MODELS] : [],
    });
  });
}
