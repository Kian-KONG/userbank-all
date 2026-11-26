import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { answer } from './chat.service.js';
import { resolvePersonaRuntime } from '../persona/persona-runtime.js';
import {
  createConversationWithPersonas,
  getConversation,
  getConversationPersonaIds,
  listConversations,
  deleteConversation,
  getMessages,
  saveMessage,
} from './context.js';
import { generateConversationTitle } from './title-generator.js';
import { runSkill } from '../skills/registry.js';
import { parseRequestedPersonaIds, requiredSegmentForStyle } from './chat-request.js';
import { normalizeMessages, writeGroupSSE } from './helpers.js';
import { sendChatDependencyError } from './chat-errors.js';
import { logtoMiddleware } from '../auth/logto.js';
import type { LogtoUser } from '../auth/logto.js';
import { requireOrgId, canAccessConversation, canReadPersonaResource } from '../auth/guards.js';
import { resolveChatLlmRequest } from '../../config/chat-model-lab.js';
import { isChatModelLabEnabled } from '../../plugins/db/seed-manifest.js';

const chatBodySchema = {
  type: 'object',
  required: ['messages'],
  properties: {
    messages: { type: 'array', minItems: 1 },
    conversationId: { type: 'string' },
    personaId: { type: 'string' },
    personaIds: { type: 'array', items: { type: 'string' } },
    styleId: { type: 'string' },
    model: { type: 'string' },
    llmApiUrl: { type: 'string' },
    llmApiKey: { type: 'string' },
  },
} as const;

export async function chatRoutes(app: FastifyInstance) {
  app.get('/conversations', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const list = await listConversations(orgId, user.sub);
    return reply.send(list);
  });

  app.delete('/conversations/:id', { preHandler: [logtoMiddleware] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { user } = request as { user: LogtoUser };
    const orgId = requireOrgId(user, reply);
    if (!orgId) return;
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    if (!canAccessConversation(conv, orgId, user.sub)) {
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
    if (!canAccessConversation(conv, orgId, user.sub)) {
      return reply.status(403).send({ error: 'Not authorized' });
    }
    const msgs = await getMessages(id);
    return reply.send(msgs);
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

  const canAccessLab = await isChatModelLabEnabled(user.sub, user.accessMode);
  const llmResolution = resolveChatLlmRequest(body, canAccessLab);
  if (!llmResolution.ok) {
    return reply.status(llmResolution.status).send({ error: llmResolution.error });
  }
  const { model: chatModel, apiUrl: llmApiUrl, apiKey: llmApiKey } = llmResolution.config;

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
      if (!canAccessConversation(conversation, orgId, user.sub)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
      conversationPersonaIds = await getConversationPersonaIds(conversationId);
      if (conversationPersonaIds.length === 0) {
        return reply.status(400).send({ error: 'Conversation has no personas' });
      }
    }

    const personaRecords = await Promise.all(conversationPersonaIds.map((id) => resolvePersonaRuntime(id)));
    for (let i = 0; i < personaRecords.length; i++) {
      const persona = personaRecords[i];
      if (!persona) {
        return reply.status(404).send({ error: `Persona not found: ${conversationPersonaIds[i]}` });
      }
      if (!canReadPersonaResource(persona, orgId, user.sub)) {
        return reply.status(403).send({ error: 'Not authorized' });
      }
    }

    const requiredSegment = requiredSegmentForStyle(styleId);
    if (requiredSegment) {
      for (const persona of personaRecords) {
        if (persona?.segment && persona.segment !== requiredSegment) {
          return reply.status(400).send({
            error: `Persona ${persona.name} is ${persona.segment}, but ${requiredSegment} style is required`,
          });
        }
      }
    }

    const personaNames: Record<string, string> = {};
    for (const persona of personaRecords) {
      if (persona) personaNames[persona.id] = persona.name;
    }

    const lastUser = [...newMessages].reverse().find(m => m.role === 'user');
    const userContent = typeof lastUser?.content === 'string'
      ? lastUser.content
      : JSON.stringify(lastUser?.content ?? '');

    let currentUserMessageId: string | undefined;
    if (!isNewConversation && userContent.trim()) {
      const saved = await saveMessage(conversationId, 'user', userContent);
      currentUserMessageId = saved.id;
    }

    await writeGroupSSE({
      reply,
      personaIds: conversationPersonaIds,
      meta: isNewConversation ? undefined : { conversationId },
      generateForPersona: async (personaId, _index, _total, emit) => {
        const persona = personaRecords.find((p) => p?.id === personaId);
        const result = await answer({
          conversationId: conversationId || undefined,
          groupId: orgId,
          userSub: user.sub,
          newMessages,
          personaSystemPrompt: persona?.systemPrompt,
          personaName: persona?.name,
          personaId,
          personaNames,
          ragMode,
          styleId,
          deferPersistence: isNewConversation,
          skipUserPersistence: true,
          currentUserMessageId,
          model: chatModel,
          llmApiUrl,
          llmApiKey,
          temperature: persona?.temperature,
          onToolEvent: (event) => {
            if (event.type === 'start') {
              emit('tool_start', { name: event.name, args: event.args ?? {} });
              return;
            }
            emit('tool_result', {
              name: event.name,
              ok: event.ok ?? false,
              summary: event.summary ?? '',
              citations: event.citations ?? [],
            });
          },
        });

        return {
          stream: result.stream,
          abort: result.abort,
          citations: result.citations,
          evidence: result.evidence,
          // Read after the stream finishes; usage arrives in the final SSE chunk.
          getUsage: () => result.usage,
        };
      },
      onDone: async (results) => {
        const resultPayload: Record<string, unknown> = {};

        if (isNewConversation) {
          const lastResult = results[results.length - 1];
          if (!userContent.trim() || !lastResult?.fullText.trim()) {
            return resultPayload;
          }

          const title = await generateConversationTitle(userContent, lastResult.fullText, {
            model: chatModel,
            apiUrl: llmApiUrl,
            apiKey: llmApiKey,
          });
          const conv = await createConversationWithPersonas(title, conversationPersonaIds, orgId, user.sub);
          conversationId = conv.id;

          await saveMessage(conv.id, 'user', userContent);
          for (const r of results) {
            if (r.fullText.trim()) {
              await saveMessage(conv.id, 'assistant', r.fullText, r.citations as any, r.personaId, r.evidence);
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
