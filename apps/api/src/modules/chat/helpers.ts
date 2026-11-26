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

export interface GroupPersonaResult {
  personaId: string;
  citations: unknown[];
  evidence?: string;
  usage: Record<string, unknown> | null;
  fullText: string;
}

export type ChatUsage = {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
} | null;

export interface GroupSSEOptions {
  reply: FastifyReply;
  personaIds: string[];
  generateForPersona: (
    personaId: string,
    index: number,
    total: number,
    emit: (event: string, data: Record<string, unknown>) => void,
  ) => Promise<{
    stream: ReadableStream<string>;
    abort: () => void;
    citations: unknown[];
    evidence?: string;
    /** Read after the stream finishes; usage arrives in the final SSE chunk. */
    getUsage?: () => ChatUsage;
  }>;
  meta?: Record<string, unknown>;
  onDone?: (results: GroupPersonaResult[]) => Promise<Record<string, unknown>>;
}

export async function writeGroupSSE(options: GroupSSEOptions): Promise<void> {
  const { reply, personaIds, generateForPersona, meta, onDone } = options;
  const raw = reply.raw as ServerResponse;
  let destroyed = false;

  const onClose = () => {
    destroyed = true;
  };

  raw.on('close', onClose);

  raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  raw.socket?.setNoDelay(true);

  const results: GroupPersonaResult[] = [];

  try {
    if (meta) {
      raw.write(`event: meta\ndata: ${JSON.stringify(meta)}\n\n`);
    }

    for (let index = 0; index < personaIds.length; index++) {
      if (destroyed) break;

      const personaId = personaIds[index];
      raw.write(`event: meta\ndata: ${JSON.stringify({
        personaId,
        personaIndex: index,
        personaTotal: personaIds.length,
      })}\n\n`);

      const emit = (event: string, data: Record<string, unknown>) => {
        if (destroyed) return;
        raw.write(`event: ${event}\ndata: ${JSON.stringify({ personaId, ...data })}\n\n`);
      };

      const { stream, abort, citations, getUsage, evidence } = await generateForPersona(
        personaId,
        index,
        personaIds.length,
        emit,
      );
      let fullText = '';
      let reader: ReadableStreamDefaultReader<string> | null = null;

      raw.write(`event: meta\ndata: ${JSON.stringify({
        personaId,
        personaIndex: index,
        personaTotal: personaIds.length,
        citations,
        evidence,
      })}\n\n`);

      try {
        reader = stream.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done || destroyed) break;
          fullText += value;
          raw.write(`data: ${JSON.stringify({ chunk: value, personaId })}\n\n`);
        }
      } finally {
        reader?.cancel().catch(() => {});
        // Always abort (idempotent): on disconnect this stops the upstream LLM fetch.
        abort();
      }

      if (destroyed) break;

      const usage = getUsage?.() ?? null;
      results.push({ personaId, citations, evidence, usage, fullText });
      raw.write(`event: persona_done\ndata: ${JSON.stringify({
        personaId,
        citations,
        evidence,
        usage,
      })}\n\n`);
    }

    let resultPayload: Record<string, unknown> = {};
    if (!destroyed && onDone) {
      resultPayload = await onDone(results);
    }

    if (!destroyed) {
      raw.write(`event: result\ndata: ${JSON.stringify(resultPayload)}\n\n`);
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
    if (!destroyed) {
      try { raw.end(); } catch { /* already closed */ }
    }
  }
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

  raw.socket?.setNoDelay(true);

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
    // Always abort (idempotent): on disconnect this stops the upstream LLM fetch.
    abort();
    if (!destroyed) {
      try { raw.end(); } catch { /* already closed */ }
    }
  }
}
