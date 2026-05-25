import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { answer } from './chat.service.js';
import { getPersona } from '../persona/persona.service.js';
import { createConversation, getConversation, updateConversationPersona, listConversations, deleteConversation, getMessages } from './context.js';
import { normalizeMessages, writeSSE } from './helpers.js';

const chatBodySchema = {
  type: 'object',
  required: ['messages'],
  properties: {
    messages: { type: 'array', minItems: 1 },
    conversationId: { type: 'string' },
    personaId: { type: 'string' },
  },
} as const;

export async function chatRoutes(app: FastifyInstance) {
  app.get('/conversations', async (_request, reply) => {
    const list = await listConversations();
    return reply.send(list);
  });

  app.delete('/conversations/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const deleted = await deleteConversation(id);
    if (!deleted) return reply.status(404).send({ error: 'Conversation not found' });
    return reply.status(204).send();
  });

  app.get('/conversations/:id/messages', async (request, reply) => {
    const { id } = request.params as { id: string };
    const conv = await getConversation(id);
    if (!conv) return reply.status(404).send({ error: 'Conversation not found' });
    const msgs = await getMessages(id);
    return reply.send(msgs);
  });

  app.post('/chat', { schema: { body: chatBodySchema } }, async (request, reply) => {
    return handleChat(request, reply, 'retrieval');
  });

  app.post('/chat/native', { schema: { body: chatBodySchema } }, async (request, reply) => {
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

  if (!conversationId) {
    if (!personaId) {
      return reply.status(400).send({ error: 'personaId is required for new conversations' });
    }
    const firstMsg = newMessages.find(m => m.role === 'user');
    const title = typeof firstMsg?.content === 'string' ? firstMsg.content.slice(0, 80) : 'New conversation';
    const conv = await createConversation(title, personaId);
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
  });

  await writeSSE({
    reply,
    stream: result.stream,
    abort: result.abort,
    meta: { conversationId },
    result: { citations: result.citations, usage: result.usage },
  });
}
