import type { ChatMessage, MessageContent } from './types.js';
import type { FastifyReply } from 'fastify';
import { ServerResponse } from 'node:http';

// ─── Message Normalization ────────────────────────────────────────

export function normalizeContent(content: unknown): MessageContent {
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

export function normalizeMessages(body: Record<string, unknown>): ChatMessage[] {
  const raw = Array.isArray(body.messages) ? body.messages : [];
  return raw.map((m: any) => ({
    role: m.role ?? 'user',
    content: normalizeContent(m.content),
  }));
}

// ─── SSE Stream Helper ────────────────────────────────────────────

export interface SSEOptions {
  reply: FastifyReply;
  stream: ReadableStream<string>;
  abort: () => void;
  meta?: Record<string, unknown>;
  result?: Record<string, unknown>;
  onDone?: (fullText: string) => Promise<void>;
}

export async function writeSSE(options: SSEOptions): Promise<void> {
  const { reply, stream, abort, meta, result, onDone } = options;
  const raw = reply.raw as ServerResponse;
  let destroyed = false;
  let fullText = '';
  let reader: ReadableStreamDefaultReader<string> | null = null;

  const onClose = () => {
    destroyed = true;
    reader?.cancel().catch(() => {});
  };

  raw.on('close', onClose);

  raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  try {
    reader = stream.getReader();

    if (meta) {
      raw.write(`event: meta\ndata: ${JSON.stringify(meta)}\n\n`);
    }

    while (true) {
      const { done, value } = await reader.read();
      if (done || destroyed) break;
      fullText += value;
      raw.write(`data: ${JSON.stringify({ chunk: value })}\n\n`);
    }

    if (!destroyed && onDone) {
      await onDone(fullText);
    }

    if (!destroyed && result) {
      raw.write(`event: result\ndata: ${JSON.stringify(result)}\n\n`);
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
    reader?.cancel().catch(() => {});
    if (!destroyed) {
      abort();
    }
    if (!destroyed) {
      try { raw.end(); } catch { /* already closed */ }
    }
  }
}
