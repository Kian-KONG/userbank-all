import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { answer } from './chat.service.js';
import { getPersona } from '../persona/persona.service.js';
import { createConversation, getConversation, updateConversationPersona, listConversations, deleteConversation, getMessages, createShare, getShare, deleteShareByConversationId, saveMessage } from './context.js';
import { generateConversationTitle } from './title-generator.js';
import { runSkill } from '../skills/registry.js';
import { normalizeMessages, writeSSE } from './helpers.js';
import { sendChatDependencyError } from './chat-errors.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { requireOrgId, hasGroupAccess } from '../auth/guards.js';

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
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const list = await listConversations(orgId);
    return reply.send(list);
  });

  app.delete('/conversations/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    if (!hasGroupAccess(conv.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const deleted = await deleteConversation(id);
    if (!deleted) return reply.status(404).send({ error: 'Conversation not found' });
    return reply.status(204).send();
  });

  app.get('/conversations/:id/messages', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    if (!hasGroupAccess(conv.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const msgs = await getMessages(id);
    return reply.send(msgs);
  });

  // ─── Share ───

  app.post('/conversations/:id/share', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    if (!hasGroupAccess(conv.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const share = await createShare(id);
    return reply.send({ shareId: share.id, url: `/shared/${share.id}` });
  });

  app.delete('/conversations/:id/share', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    if (!hasGroupAccess(conv.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    const deleted = await deleteShareByConversationId(id);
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
  const { user } = request as { user: LogtoUser };
  const orgId = requireOrgId(user, reply);
  if (!orgId) return;

  const body = request.body as Record<string, unknown>;

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return reply.status(400).send({ error: 'messages array is required' });
  }

  const newMessages = normalizeMessages(body);

  let conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';
  const requestedPersonaId = typeof body.personaId === 'string' && body.personaId ? body.personaId : null;

  try {
    let requestedPersona: Awaited<ReturnType<typeof getPersona>> = null;
    if (requestedPersonaId) {
      requestedPersona = await getPersona(requestedPersonaId);
      if (!requestedPersona) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!hasGroupAccess(requestedPersona.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
    }

    const isNewConversation = !conversationId;

    let conversation: Awaited<ReturnType<typeof getConversation>> = null;
    if (isNewConversation) {
      if (!requestedPersonaId) {
        return reply.status(400).send({ error: 'personaId is required for new conversations' });
      }
    } else {
      conversation = await getConversation(conversationId);
      if (!conversation) {
        return reply.status(404).send({ error: 'Conversation not found' });
      }
      if (!hasGroupAccess(conversation.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      if (requestedPersonaId && requestedPersonaId !== conversation.personaId) {
        await updateConversationPersona(conversationId, requestedPersonaId);
      }
    }

    const effectivePersonaId = requestedPersonaId ?? conversation?.personaId ?? null;

    let personaSystemPrompt: string | undefined;
    if (requestedPersona?.systemPrompt) {
      personaSystemPrompt = requestedPersona.systemPrompt;
    } else if (effectivePersonaId) {
      const conversationPersona = await getPersona(effectivePersonaId);
      if (!conversationPersona) {
        return reply.status(404).send({ error: 'Persona not found' });
      }
      if (!hasGroupAccess(conversationPersona.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      if (conversationPersona.systemPrompt) {
        personaSystemPrompt = conversationPersona.systemPrompt;
      }
    }

    const result = await answer({
      conversationId: conversationId || undefined,
      groupId: orgId,
      newMessages,
      personaSystemPrompt,
      personaId: effectivePersonaId ?? undefined,
      ragMode,
      styleId: typeof body.styleId === 'string' ? body.styleId : undefined,
      deferPersistence: isNewConversation,
    });

    const sseResult: Record<string, unknown> = {
      citations: result.citations,
      usage: result.usage,
    };

    await writeSSE({
      reply,
      stream: result.stream,
      abort: result.abort,
      meta: isNewConversation ? undefined : { conversationId },
      result: sseResult,
      onDone: async (fullText) => {
        if (!isNewConversation || !fullText.trim() || !requestedPersonaId) return;

        const firstUser = newMessages.find(m => m.role === 'user');
        const userContent = typeof firstUser?.content === 'string'
          ? firstUser.content
          : JSON.stringify(firstUser?.content ?? '');

        const title = await generateConversationTitle(userContent, fullText);
        const conv = await createConversation(title, requestedPersonaId, orgId);
        await saveMessage(conv.id, 'user', userContent);
        await saveMessage(conv.id, 'assistant', fullText, result.citations);
        runSkill('memory-extractor', {
          conversationId: conv.id,
          userMessage: userContent,
          assistantResponse: fullText,
        }).catch((err) => request.log.warn({ err }, 'Memory extraction failed'));

        sseResult.conversationId = conv.id;
        sseResult.title = title;
      },
    });
  } catch (err) {
    request.log.error({ err }, 'Chat request failed');
    return sendChatDependencyError(reply, err);
  }
}
