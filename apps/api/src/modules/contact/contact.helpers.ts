import type { FastifyReply, FastifyRequest } from 'fastify';
import { hasGroupAccess, requireOrgId } from '../auth/guards.js';
import type { LogtoUser } from '../auth/logto.js';
import { getConversation, getMessages } from '../chat/context.js';
import { isMailConfigured } from '../../plugins/mail.js';

export function ensureMailConfigured(reply: FastifyReply): boolean {
  if (!isMailConfigured()) {
    void reply.status(503).send({ error: 'EMAIL_NOT_CONFIGURED' });
    return false;
  }
  return true;
}

export function trimMessage(value: string | undefined): string {
  return value?.trim() ?? '';
}

export function requireAuthenticatedOrg(
  request: FastifyRequest,
  reply: FastifyReply,
): { user: LogtoUser; orgId: string } | null {
  const { user } = request as { user: LogtoUser };
  const orgId = requireOrgId(user, reply);
  if (!orgId) return null;
  return { user, orgId };
}

export async function requireConversationForOrg(
  conversationId: string,
  orgId: string,
  reply: FastifyReply,
) {
  const conversation = await getConversation(conversationId);
  if (!conversation) {
    void reply.status(404).send({ error: 'Conversation not found' });
    return null;
  }
  if (!hasGroupAccess(conversation.groupId, orgId)) {
    void reply.status(403).send({ error: 'Not authorized' });
    return null;
  }

  const messageRows = await getMessages(conversationId);
  if (messageRows.length === 0) {
    void reply.status(400).send({ error: 'Conversation has no messages' });
    return null;
  }

  return { conversation, messageRows };
}

export function handleMailSendError(
  request: FastifyRequest,
  reply: FastifyReply,
  error: unknown,
  context: Record<string, unknown>,
  logMessage: string,
) {
  request.log.error({ err: error, ...context }, logMessage);
  return reply.status(502).send({ error: 'Failed to send email' });
}
