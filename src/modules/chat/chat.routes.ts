import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { answer } from './chat.service.js';
import { getPersona } from '../persona/persona.service.js';
import { createConversation, getConversation, updateConversationPersona, listConversations, deleteConversation, getMessages, createShare, getShare, deleteShare } from './context.js';
import { normalizeMessages, writeSSE } from './helpers.js';
import { sendChatDependencyError } from './chat-errors.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';

const chatBodySchema = {
  type: 'object',
  required: ['messages'],
  properties: {
    messages: { type: 'array', minItems: 1 },
    conversationId: { type: 'string' },
    personaId: { type: 'string' },
    styleId: { type: 'string' },
  },
} as const;

export async function chatRoutes(app: FastifyInstance) {
  app.get('/conversations', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const list = await listConversations(user.orgId);
    return reply.send(list);
  });

  app.delete('/conversations/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    if (conv.groupId && user.orgId !== conv.groupId) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const deleted = await deleteConversation(id);
    if (!deleted) return reply.status(404).send({ error: 'Conversation not found' });
    return reply.status(204).send();
  });

  app.get('/conversations/:id/messages', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    if (conv.groupId && user.orgId !== conv.groupId) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const msgs = await getMessages(id);
    return reply.send(msgs);
  });

  // ─── Share ───

  app.post('/conversations/:id/share', async (request, reply) => {
    const { id } = request.params as { id: string };
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    const share = await createShare(id);
    return reply.send({ shareId: share.id, url: `/share/${share.id}` });
  });

  app.delete('/conversations/:id/share', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deleteShare(id);
    if (!deleted) return reply.status(404).send({ error: 'Share not found' });
    return reply.status(204).send();
  });

  app.get('/shared/:shareId', async (request, reply) => {
    const { shareId } = request.params as { shareId: string };
    const share = await getShare(shareId);
    if (!share) return reply.status(404).send({ error: 'Share not found or expired' });

    const conv = await getConversation(share.conversationId);
    const msgs = await getMessages(share.conversationId);
    let personaName: string | undefined;
    if (conv?.personaId) {
      const persona = await getPersona(conv.personaId);
      personaName = persona?.name;
    }

    return reply.send({
      title: conv?.title || 'Shared Conversation',
      personaName,
      messages: msgs.filter(m => m.role === 'user' || m.role === 'assistant')
        .map(m => ({ role: m.role, content: m.content, createdAt: m.createdAt })),
      createdAt: conv?.createdAt,
    });
  });

  // ─── Chat ───

  app.post('/chat', { preHandler: [logtoMiddleware], schema: { body: chatBodySchema } }, async (request, reply) => {
    return handleChat(request, reply, 'retrieval');
  });

  app.post('/chat/native', { preHandler: [logtoMiddleware], schema: { body: chatBodySchema } }, async (request, reply) => {
    return handleChat(request, reply, 'native');
  });
}

async function handleChat(
  request: FastifyRequest,
  reply: FastifyReply,
  ragMode: 'retrieval' | 'native',
) {
  const body = request.body as Record<string, unknown>;

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return reply.status(400).send({ error: 'messages array is required' });
  }

  const newMessages = normalizeMessages(body);

  let conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';
  const personaId = typeof body.personaId === 'string' && body.personaId ? body.personaId : null;

  try {
    if (!conversationId) {
      if (!personaId) {
        return reply.status(400).send({ error: 'personaId is required for new conversations' });
      }
      const firstMsg = newMessages.find(m => m.role === 'user');
      const title = typeof firstMsg?.content === 'string' ? firstMsg.content.slice(0, 80) : 'New conversation';
      const { user } = request as { user: LogtoUser };
      const conv = await createConversation(title, personaId, user.orgId);
      conversationId = conv.id;
    } else if (personaId) {
      await updateConversationPersona(conversationId, personaId);
    }

    let personaSystemPrompt: string | undefined;
    if (personaId) {
      const persona = await getPersona(personaId);
      if (persona?.systemPrompt) {
        personaSystemPrompt = persona.systemPrompt;
      }
    }

    const result = await answer({
      conversationId,
      newMessages,
      personaSystemPrompt,
      personaId: personaId ?? undefined,
      ragMode,
      styleId: typeof body.styleId === 'string' ? body.styleId : undefined,
    });

    await writeSSE({
      reply,
      stream: result.stream,
      abort: result.abort,
      meta: { conversationId },
      result: { citations: result.citations, usage: result.usage },
    });
  } catch (err) {
    request.log.error({ err }, 'Chat request failed');
    return sendChatDependencyError(reply, err);
  }
}
