import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { answer } from './chat.service.js';
import { getPersona } from '../persona/persona.service.js';
import {
  createConversationWithPersonas,
  getConversation,
  getConversationPersonaIds,
  listConversations,
  deleteConversation,
  getMessages,
  createShare,
  getShare,
  deleteShareByConversationId,
  saveMessage,
} from './context.js';
import { generateConversationTitle } from './title-generator.js';
import { runSkill } from '../skills/registry.js';
import { parseRequestedPersonaIds, requiredSegmentForStyle } from './chat-request.js';
import { normalizeMessages, writeGroupSSE } from './helpers.js';
import { sendChatDependencyError } from './chat-errors.js';
import { renderConversationPdf } from './chat-pdf.service.js';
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
    personaIds: { type: 'array', items: { type: 'string' } },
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

  app.get('/conversations/:id/export/pdf', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;

    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    if (!hasGroupAccess(conv.groupId, orgId)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }

    try {
      const { buffer, filename } = await renderConversationPdf(id);
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to export PDF';
      if (message === 'Conversation not found') {
        return reply.status(404).send({ error: message });
      }
      if (message === 'Conversation has no messages') {
        return reply.status(400).send({ error: message });
      }
      request.log.error({ err }, 'Conversation PDF export failed');
      return reply.status(500).send({ error: 'Failed to export PDF' });
    }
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
    const personaIds = await getConversationPersonaIds(share.conversationId);
    let personaName: string | undefined;
    if (personaIds.length === 1) {
      const persona = await getPersona(personaIds[0]);
      personaName = persona?.name;
    }

    return reply.send({
      title: conv?.title || 'Shared Conversation',
      personaName,
      messages: msgs.filter(m => m.role === 'user' || m.role === 'assistant')
        .map(m => ({
          role: m.role,
          content: m.content,
          personaId: m.personaId ?? undefined,
          createdAt: m.createdAt,
        })),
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
  const styleId = typeof body.styleId === 'string' ? body.styleId : undefined;
  const requestedPersonaIds = parseRequestedPersonaIds(body);

  let conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';

  try {
    const isNewConversation = !conversationId;

    if (isNewConversation && requestedPersonaIds.length === 0) {
      return reply.status(400).send({ error: 'personaId or personaIds is required for new conversations' });
    }

    let conversationPersonaIds: string[] = [];

    if (isNewConversation) {
      conversationPersonaIds = requestedPersonaIds;
    } else {
      const conversation = await getConversation(conversationId);
      if (!conversation) {
        return reply.status(404).send({ error: 'Conversation not found' });
      }
      if (!hasGroupAccess(conversation.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      conversationPersonaIds = await getConversationPersonaIds(conversationId);
      if (conversationPersonaIds.length === 0) {
        return reply.status(400).send({ error: 'Conversation has no personas' });
      }
    }

    const personaRecords = await Promise.all(conversationPersonaIds.map((id) => getPersona(id)));
    for (let i = 0; i < personaRecords.length; i++) {
      const persona = personaRecords[i];
      if (!persona) {
        return reply.status(404).send({ error: `Persona not found: ${conversationPersonaIds[i]}` });
      }
      if (!hasGroupAccess(persona.groupId, orgId)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
    }

    const requiredSegment = requiredSegmentForStyle(styleId);
    if (requiredSegment) {
      for (const persona of personaRecords) {
        if (persona?.traits?.segment && persona.traits.segment !== requiredSegment) {
          return reply.status(400).send({
            error: `Persona ${persona.name} is ${persona.traits.segment}, but ${requiredSegment} style is required`,
          });
        }
      }
    }

    const personaNames: Record<string, string> = {};
    for (const persona of personaRecords) {
      if (persona) personaNames[persona.id] = persona.name;
    }

    const firstUser = newMessages.find(m => m.role === 'user');
    const userContent = typeof firstUser?.content === 'string'
      ? firstUser.content
      : JSON.stringify(firstUser?.content ?? '');

    if (!isNewConversation && userContent.trim()) {
      await saveMessage(conversationId, 'user', userContent);
    }

    await writeGroupSSE({
      reply,
      personaIds: conversationPersonaIds,
      meta: isNewConversation ? undefined : { conversationId },
      generateForPersona: async (personaId) => {
        const persona = personaRecords.find((p) => p?.id === personaId);
        const result = await answer({
          conversationId: conversationId || undefined,
          groupId: orgId,
          newMessages,
          personaSystemPrompt: persona?.systemPrompt,
          personaName: persona?.name,
          personaId,
          personaNames,
          ragMode,
          styleId,
          deferPersistence: isNewConversation,
          skipUserPersistence: true,
        });

        return {
          stream: result.stream,
          abort: result.abort,
          citations: result.citations,
          usage: result.usage as Record<string, unknown> | null,
        };
      },
      onDone: async (results) => {
        const resultPayload: Record<string, unknown> = {};

        if (isNewConversation) {
          const lastResult = results[results.length - 1];
          if (!userContent.trim() || !lastResult?.fullText.trim()) {
            return resultPayload;
          }

          const title = await generateConversationTitle(userContent, lastResult.fullText);
          const conv = await createConversationWithPersonas(title, conversationPersonaIds, orgId);
          conversationId = conv.id;

          await saveMessage(conv.id, 'user', userContent);
          for (const r of results) {
            if (r.fullText.trim()) {
              await saveMessage(conv.id, 'assistant', r.fullText, r.citations as any, r.personaId);
              runSkill('memory-extractor', {
                conversationId: conv.id,
                userMessage: userContent,
                assistantResponse: r.fullText,
              }).catch((err) => request.log.warn({ err }, 'Memory extraction failed'));
            }
          }

          resultPayload.conversationId = conv.id;
          resultPayload.title = title;
        } else {
          resultPayload.conversationId = conversationId;
        }

        return resultPayload;
      },
    });
  } catch (err) {
    request.log.error({ err }, 'Chat request failed');
    return sendChatDependencyError(reply, err);
  }
}
