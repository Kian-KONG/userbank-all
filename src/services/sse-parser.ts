import type { Citation, Usage } from '../types/chat';
import { createError } from '@/lib/errors';

export interface SSEChatResult {
  answer: string;
  conversationId?: string;
  title?: string;
  citations: Citation[];
  usage: Usage;
}

export async function parseChatSSE(
  response: Response,
  onChunk?: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<SSEChatResult> {
  if (!response.body) {
    throw createError('The server returned an empty response.', {
      code: 'server',
      retriable: true,
    });
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let answer = '';
  let conversationId: string | undefined;
  let title: string | undefined;
  let citations: Citation[] = [];
  let usage: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  let errorMessage: string | undefined;

  let buffer = '';

  const processEvent = (eventText: string) => {
    const lines = eventText.split('\n');
    let eventType = '';

    for (const line of lines) {
      if (line.startsWith('event: ')) {
        eventType = line.slice(7).trim();
        continue;
      }
      if (!line.startsWith('data: ')) continue;

      const raw = line.slice(6);
      if (raw === '[DONE]') continue;

      try {
        const parsed = JSON.parse(raw);

        switch (eventType) {
          case 'meta':
            if (parsed.conversationId) conversationId = parsed.conversationId;
            if (typeof parsed.title === 'string' && parsed.title.trim()) {
              title = parsed.title.trim();
            }
            break;
          case 'result':
            if (parsed.citations) citations = parsed.citations;
            if (parsed.usage) usage = parsed.usage;
            if (typeof parsed.conversationId === 'string' && parsed.conversationId) {
              conversationId = parsed.conversationId;
            }
            if (typeof parsed.title === 'string' && parsed.title.trim()) {
              title = parsed.title.trim();
            }
            break;
          case 'error': {
            const raw = parsed.error || parsed.message || 'Unknown server error';
            const dep = typeof parsed.dependency === 'string' ? parsed.dependency : undefined;
            const cause = typeof parsed.cause === 'string' ? parsed.cause : undefined;
            if (import.meta.env.DEV && (dep || cause)) {
              const meta = [dep, cause].filter(Boolean).join(' · ');
              errorMessage = meta ? `${raw} (${meta})` : String(raw);
            } else {
              errorMessage = String(raw);
            }
            break;
          }
          default:
            if (parsed.chunk) {
              answer += parsed.chunk;
              onChunk?.(parsed.chunk);
            }
        }
      } catch {
        // skip unparseable data
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    if (signal?.aborted) break;

    buffer += value;

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      if (part.trim()) processEvent(part);
    }
  }

  if (buffer.trim()) processEvent(buffer);

  if (errorMessage) {
    throw createError(errorMessage, { code: 'server', retriable: true });
  }

  return { answer, conversationId, title, citations, usage };
}
