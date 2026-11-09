import { env } from '../../config/env.js';
import type { ChatMessage, LLMMessage, LLMResponse, LLMJsonOptions, LLMStreamResult } from './types.js';

const LLM_STREAM_TIMEOUT_MS = 120_000;
const LLM_FIRST_TOKEN_TIMEOUT_MS = 40_000;
const LLM_STREAM_ATTEMPTS = 2;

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

export function complete(
  messages: ChatMessage[],
  options?: { model?: string; apiUrl?: string; apiKey?: string; temperature?: number },
): LLMStreamResult {
  const apiUrl = options?.apiUrl ?? env.LLM_API_URL;
  const apiKey = options?.apiKey ?? env.LLM_API_KEY;
  const model = options?.model ?? env.LLM_MODEL;
  return streamChat(apiUrl, apiKey, model, messages, { temperature: options?.temperature });
}

export async function completeJson(
  messages: LLMMessage[],
  options: LLMJsonOptions = {},
): Promise<LLMResponse> {
  const {
    prefix,
    model = env.LLM_MODEL,
    apiUrl = env.LLM_API_URL,
    apiKey = env.LLM_API_KEY,
    temperature = 0.1,
    maxTokens = 2000,
    timeout = 120_000,
  } = options;

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    }),
    signal: AbortSignal.timeout(timeout),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`LLM API error: ${response.status} ${text}`);
  }

  return response.json() as Promise<LLMResponse>;
}

function isRetryableStreamError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  return lower.includes('timeout') || lower.includes('aborted') || lower.includes('abort');
}

export function streamChat(
  apiUrl: string,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  options?: { temperature?: number },
): LLMStreamResult {
  const abortController = new AbortController();
  let attemptAbort: AbortController | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let cleanup = false;
  let collectedUsage: LLMStreamResult['usage'] = null;

  function finalize() {
    if (cleanup) return;
    cleanup = true;
    try { reader?.releaseLock(); } catch { /* already released */ }
  }

  const stream = new ReadableStream<string>({
    async start(controller) {
      const overallTimer = setTimeout(() => {
        abortController.abort(new Error('LLM request timeout after 120s'));
      }, LLM_STREAM_TIMEOUT_MS);

      let emitted = false;
      try {
        for (let attempt = 0; attempt < LLM_STREAM_ATTEMPTS; attempt++) {
          if (cleanup || abortController.signal.aborted) break;
          attemptAbort = new AbortController();
          const combined = AbortSignal.any([abortController.signal, attemptAbort.signal]);
          const firstTokenTimer = setTimeout(() => {
            attemptAbort?.abort(new Error('LLM first token timeout after 40s'));
          }, LLM_FIRST_TOKEN_TIMEOUT_MS);

          try {
            const response = await fetch(apiUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                model,
                messages,
                stream: true,
                ...(options?.temperature != null ? { temperature: options.temperature } : {}),
              }),
              signal: combined,
            });

            if (!response.ok) {
              const text = await response.text();
              throw new Error(`LLM API error: ${response.status} ${text}`);
            }

            if (!response.body) {
              throw new Error('LLM response body is null');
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
                  if (content) {
                    emitted = true;
                    clearTimeout(firstTokenTimer);
                    controller.enqueue(content);
                  }
                } catch {
                  // skip unparseable lines
                }
              }
            }

            controller.close();
            return;
          } catch (err) {
            try { reader?.cancel(); } catch { /* ignore */ }
            reader = null;
            if (
              !emitted
              && attempt + 1 < LLM_STREAM_ATTEMPTS
              && !cleanup
              && isRetryableStreamError(err)
            ) {
              continue;
            }
            controller.error(err instanceof Error ? err : new Error(String(err)));
            return;
          } finally {
            clearTimeout(firstTokenTimer);
          }
        }
      } finally {
        clearTimeout(overallTimer);
        finalize();
      }
    },
    cancel() {
      abortController.abort(new Error('Stream cancelled by consumer'));
      attemptAbort?.abort(new Error('Stream cancelled by consumer'));
      finalize();
    },
  });

  return {
    stream,
    abort: () => {
      abortController.abort(new Error('Stream aborted'));
      attemptAbort?.abort(new Error('Stream aborted'));
      finalize();
    },
    usage: collectedUsage,
  };
}
