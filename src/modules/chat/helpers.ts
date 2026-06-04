import type { ChatMessage, MessageContent } from './types.js';
import type { FastifyReply } from 'fastify';
import { ServerResponse } from 'node:http';
import { classifyChatDependencyError } from './chat-errors.js';

// ─── Message Normalization ────────────────────────────────────────

export function normalizeContent(content: unknown): MessageContent {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part: Record<string, unknown>) => {
      if (part?.type === 'image_url') {
        const url = (part.image_url as Record<string, unknown>)?.url as string ?? part.image_url as string ?? '';
        return { type: 'image_url' as const, image_url: { url } };
      }
      return { type: 'text' as const, text: typeof part.text === 'string' ? part.text : String(part.text ?? '') };
    });
  }
  if (content && typeof content === 'object') {
    return String(JSON.stringify(content));
  }
  return '';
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
      const body = classifyChatDependencyError(err);
      try {
        raw.write(`event: error\ndata: ${JSON.stringify(body)}\n\n`);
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
