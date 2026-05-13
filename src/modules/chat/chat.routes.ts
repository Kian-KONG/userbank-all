import { FastifyInstance } from 'fastify';
import { answer } from './chat.service.js';
import type { AnswerResult } from './chat.service.js';
import { getPersona } from '../persona/persona.service.js';
import { createConversation, getConversation, listConversations, deleteConversation, getMessages } from './context.js';
import type { ChatMessage, MessageContent } from './types.js';

function normalizeContent(content: unknown): MessageContent {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part: any) => {
      if (part?.type === 'image_url') {
        return { type: 'image_url', image_url: { url: part.image_url?.url ?? part.image_url ?? '' } };
      }
      return { type: 'text', text: typeof part.text === 'string' ? part.text : String(part.text ?? '') };
    });
  }
  return String(content ?? '');
}

function normalizeMessages(body: Record<string, unknown>): ChatMessage[] {
  const raw = Array.isArray(body.messages) ? body.messages : [];
  return raw.map((m: any) => ({
    role: m.role ?? 'user',
    content: normalizeContent(m.content),
  }));
}

export async function chatRoutes(app: FastifyInstance) {
  // --- Conversation management ---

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

  // --- Chat (traditional RAG) ---

  app.post('/chat', async (request, reply) => {
    return handleChat(request, reply, 'retrieval');
  });

  // --- Chat (native long-context RAG) ---

  app.post('/chat/native', async (request, reply) => {
    return handleChat(request, reply, 'native');
  });
}

async function handleChat(
  request: any,
  reply: any,
  ragMode: 'retrieval' | 'native',
) {
    const body = request.body as Record<string, unknown>;

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return reply.status(400).send({ error: 'messages array is required' });
    }

    const newMessages = normalizeMessages(body);

    // Get or create conversation (server-side persistence)
    let conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';
    if (!conversationId) {
      const firstMsg = newMessages.find(m => m.role === 'user');
      const title = typeof firstMsg?.content === 'string' ? firstMsg.content.slice(0, 80) : 'New conversation';
      const conv = await createConversation(title, typeof body.personaId === 'string' ? body.personaId : undefined);
      conversationId = conv.id;
    }

    // Fetch persona if provided
    let personaSystemPrompt: string | undefined;
    if (typeof body.personaId === 'string' && body.personaId) {
      const persona = await getPersona(body.personaId);
      if (persona?.systemPrompt) {
        personaSystemPrompt = persona.systemPrompt;
      }
    }

    const raw = reply.raw;
    let destroyed = false;

    raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    let result: AnswerResult | null = null;
    let reader: ReadableStreamDefaultReader<string> | null = null;

    const onClose = () => {
      destroyed = true;
      reader?.cancel().catch(() => {});
    };

    raw.on('close', onClose);

    try {
      result = await answer({ conversationId, newMessages, personaSystemPrompt, personaId: typeof body.personaId === 'string' ? body.personaId : undefined, ragMode });
      reader = result.stream.getReader();

      // Send conversationId as first SSE event so frontend can persist it
      raw.write(`event: meta\ndata: ${JSON.stringify({ conversationId })}\n\n`);

      while (true) {
        const { done, value } = await reader.read();
        if (done || destroyed) break;
        raw.write(`data: ${JSON.stringify({ chunk: value })}\n\n`);
      }

      if (!destroyed) {
        const usage = result?.usage;
        const citations = result?.citations ?? [];
        raw.write(`event: result\ndata: ${JSON.stringify({ citations, usage })}\n\n`);
        raw.write('data: [DONE]\n\n');
      }
    } catch (err) {
      if (!destroyed) {
        const message = err instanceof Error ? err.message : String(err);
        try {
          raw.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
        } catch { /* ignore */ }
      }
    } finally {
      raw.removeListener('close', onClose);
      result?.abort();
      reader?.cancel().catch(() => {});
      if (!destroyed) {
        try { raw.end(); } catch { /* already closed */ }
      }
    }
}
