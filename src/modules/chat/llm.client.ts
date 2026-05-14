import { env } from '../../config/env.js';
import type { ChatMessage, LLMStreamResult } from './types.js';

interface LLMChunk {
  choices: {
    delta: { content?: string };
    finish_reason: string | null;
  }[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export function complete(messages: ChatMessage[]): LLMStreamResult {
  return streamChat(env.LLM_API_URL, env.LLM_API_KEY, env.LLM_MODEL, messages);
}

export function streamChat(
  apiUrl: string,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
): LLMStreamResult {
  const abortController = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    abortController.abort(new Error('LLM request timeout after 120s'));
  }, 120_000);

  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let cleanup = false;

  const collectedUsage: LLMStreamResult['usage'] = null;

  function finalize() {
    if (cleanup) return;
    cleanup = true;
    if (timer) { clearTimeout(timer); timer = null; }
    try { reader?.releaseLock(); } catch { /* already released */ }
  }

  const stream = new ReadableStream<string>({
    async start(controller) {
      try {
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
          },
          body: JSON.stringify({ model, messages, stream: true }),
          signal: abortController.signal,
        });

        if (!response.ok) {
          const text = await response.text();
          controller.error(new Error(`LLM API error: ${response.status} ${text}`));
          return;
        }

        if (!response.body) {
          controller.error(new Error('LLM response body is null'));
          return;
        }

        reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || !trimmed.startsWith('data:')) continue;
            const jsonStr = trimmed.slice(5).trim();
            if (jsonStr === '[DONE]') {
              controller.close();
              return;
            }

            try {
              const parsed = JSON.parse(jsonStr) as LLMChunk;
              if (parsed.usage) {
                (collectedUsage as LLMStreamResult['usage'] | null) = parsed.usage;
              }
              const content = parsed.choices?.[0]?.delta?.content;
              if (content) controller.enqueue(content);
            } catch {
              // skip unparseable lines
            }
          }
        }

        controller.close();
      } catch (err) {
        if (!cleanup) {
          controller.error(err instanceof Error ? err : new Error(String(err)));
        }
      } finally {
        finalize();
      }
    },
    cancel() {
      abortController.abort(new Error('Stream cancelled by consumer'));
      finalize();
    },
  });

  return {
    stream,
    abort: () => {
      abortController.abort(new Error('Stream aborted'));
      finalize();
    },
    usage: collectedUsage,
  };
}
