import { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { uploadMedia, analyzeProduct } from './product.service.js';
import { getPersona } from '../persona/persona.service.js';
import { createConversation, saveMessage } from '../chat/context.js';
import type { ChatMessage, MessageContent } from '../chat/types.js';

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

export async function productRoutes(app: FastifyInstance) {
  // Serve media files
  app.get('/media/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    const { readFile } = await import('node:fs/promises');
    const path = join(process.cwd(), 'data', 'media', filename);
    try {
      const data = await readFile(path);
      const ext = filename.split('.').pop()?.toLowerCase() || '';
      const mime = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : ext === 'pdf' ? 'application/pdf' : 'application/octet-stream';
      return reply.header('Content-Type', mime).send(data);
    } catch {
      return reply.status(404).send({ error: 'Media not found' });
    }
  });

  app.post('/product/media/upload', async (request, reply) => {
    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const ext = data.filename.split('.').pop() || 'bin';
    const tmpFile = join(os.tmpdir(), `${randomUUID()}.${ext}`);
    const buffer = await data.toBuffer();
    await writeFile(tmpFile, buffer);

    try {
      const result = await uploadMedia(data.filename, tmpFile);
      return reply.send(result);
    } catch (err) {
      await unlink(tmpFile).catch(() => {});
      throw err;
    }
  });

  app.post('/product/chat', async (request, reply) => {
    const body = request.body as Record<string, unknown>;

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return reply.status(400).send({ error: 'messages array is required' });
    }

    const newMessages = normalizeMessages(body);

    // Get or create conversation
    let conversationId = typeof body.conversationId === 'string' ? body.conversationId : '';
    if (!conversationId) {
      const firstMsg = newMessages.find(m => m.role === 'user');
      const title = typeof firstMsg?.content === 'string' ? firstMsg.content.slice(0, 80) : 'Product chat';
      const conv = await createConversation(title, typeof body.personaId === 'string' ? body.personaId : undefined);
      conversationId = conv.id;
    }

    // Save user messages
    for (const msg of newMessages) {
      if (msg.role === 'user') {
        await saveMessage(conversationId, 'user', typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content));
      }
    }

    // Fetch persona if provided
    let personaSystemPrompt: string | undefined;
    if (typeof body.personaId === 'string' && body.personaId) {
      const persona = await getPersona(body.personaId);
      if (persona?.systemPrompt) {
        personaSystemPrompt = persona.systemPrompt;
      }
    }

    const messages = [...newMessages];
    if (personaSystemPrompt) {
      messages.unshift({ role: 'system', content: personaSystemPrompt });
    }

    const raw = reply.raw;
    let destroyed = false;

    raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    let result: Awaited<ReturnType<typeof analyzeProduct>> | null = null;
    let reader: ReadableStreamDefaultReader<string> | null = null;

    const onClose = () => {
      destroyed = true;
      reader?.cancel().catch(() => {});
      result?.abort();
    };

    raw.on('close', onClose);

    let fullResponse = '';

    try {
      result = await analyzeProduct(messages);
      reader = result.stream.getReader();

      // Send conversationId as first SSE event
      raw.write(`event: meta\ndata: ${JSON.stringify({ conversationId })}\n\n`);

      while (true) {
        const { done, value } = await reader.read();
        if (done || destroyed) break;
        fullResponse += value;
        raw.write(`data: ${JSON.stringify({ chunk: value })}\n\n`);
      }

      // Save assistant response
      if (fullResponse && !destroyed) {
        saveMessage(conversationId, 'assistant', fullResponse).catch(() => {});
      }

      if (!destroyed) {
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
  });
}
