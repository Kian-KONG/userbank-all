import { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { uploadMedia, analyzeProduct } from './product.service.js';
import { getPersona } from '../persona/persona.service.js';
import { createConversation, saveMessage } from '../chat/context.js';
import { normalizeMessages, writeSSE } from '../chat/helpers.js';
import { isOssEnabled, getOssClient } from '../../plugins/oss.js';
import { getReplyStyle } from '../chat/reply-styles.service.js';

const chatBodySchema = {
  type: 'object',
  required: ['messages'],
  properties: {
    messages: { type: 'array', minItems: 1 },
    conversationId: { type: 'string' },
    personaId: { type: 'string' },
  },
} as const;

export async function productRoutes(app: FastifyInstance) {
  app.get('/media/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }

    if (isOssEnabled()) {
      const url = getOssClient().signatureUrl(`media/${filename}`, { expires: 3600 });
      return reply.redirect(url, 302);
    }

    const { readFile } = await import('node:fs/promises');
    const mediaPath = join(process.cwd(), 'data', 'media', filename);
    try {
      const data = await readFile(mediaPath);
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
      throw err;
    } finally {
      await unlink(tmpFile).catch(() => {});
    }
  });

  app.post('/product/chat', { schema: { body: chatBodySchema } }, async (request, reply) => {
    const body = request.body as { messages: unknown[]; conversationId?: string; personaId?: string };

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      return reply.status(400).send({ error: 'messages array is required' });
    }

    const newMessages = normalizeMessages(body as Record<string, unknown>);

    let conversationId = body.conversationId || '';
    if (!conversationId) {
      const firstMsg = newMessages.find(m => m.role === 'user');
      const title = typeof firstMsg?.content === 'string' ? firstMsg.content.slice(0, 80) : 'Product chat';
      const conv = await createConversation(title, body.personaId);
      conversationId = conv.id;
    }

    for (const msg of newMessages) {
      if (msg.role === 'user') {
        await saveMessage(conversationId, 'user', typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content));
      }
    }

    let personaSystemPrompt: string | undefined;
    if (body.personaId) {
      const persona = await getPersona(body.personaId);
      if (persona?.systemPrompt) {
        personaSystemPrompt = persona.systemPrompt;
      }
    }

    const messages = [...newMessages];
    if (personaSystemPrompt) {
      const evalStyle = await getReplyStyle('product_eval');
      const stylePrompt = evalStyle?.prompt || '';
      messages.unshift({ role: 'system', content: `${stylePrompt}\n\n${personaSystemPrompt}` });
    }

    const result = await analyzeProduct(messages);

    await writeSSE({
      reply,
      stream: result.stream,
      abort: result.abort,
      meta: { conversationId },
      onDone: async (fullText) => {
        if (fullText) {
          saveMessage(conversationId, 'assistant', fullText).catch((err) => {
            console.warn('Failed to save product assistant message:', err);
          });
        }
      },
    });
  });
}
