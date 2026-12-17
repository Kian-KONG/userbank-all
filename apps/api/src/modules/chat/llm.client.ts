import { env } from '../../config/env.js';
import type { ChatMessage, LLMMessage, LLMResponse, LLMJsonOptions, LLMStreamResult } from './types.js';

const LLM_STREAM_TIMEOUT_MS = env.LLM_STREAM_TIMEOUT_MS;
const LLM_FIRST_TOKEN_TIMEOUT_MS = env.LLM_FIRST_TOKEN_TIMEOUT_MS;
const LLM_STREAM_TIMEOUT_S = LLM_STREAM_TIMEOUT_MS / 1000;
const LLM_FIRST_TOKEN_TIMEOUT_S = LLM_FIRST_TOKEN_TIMEOUT_MS / 1000;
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
  let includeStreamUsage = true;

  function finalize() {
    if (cleanup) return;
    cleanup = true;
    try { reader?.releaseLock(); } catch { /* already released */ }
  }

  const stream = new ReadableStream<string>({
    async start(controller) {
      const overallTimer = setTimeout(() => {
        abortController.abort(new Error(`LLM request timeout after ${LLM_STREAM_TIMEOUT_S}s`));
      }, LLM_STREAM_TIMEOUT_MS);

      let emitted = false;
      try {
        for (let attempt = 0; attempt < LLM_STREAM_ATTEMPTS; attempt++) {
          if (cleanup || abortController.signal.aborted) break;
          attemptAbort = new AbortController();
          const combined = AbortSignal.any([abortController.signal, attemptAbort.signal]);
          const firstTokenTimer = setTimeout(() => {
            attemptAbort?.abort(new Error(`LLM first token timeout after ${LLM_FIRST_TOKEN_TIMEOUT_S}s`));
          }, LLM_FIRST_TOKEN_TIMEOUT_MS);

          try {
            const requestBody = (includeUsage: boolean) => JSON.stringify({
              model,
              messages,
              stream: true,
              ...(includeUsage ? { stream_options: { include_usage: true } } : {}),
              ...(options?.temperature != null ? { temperature: options.temperature } : {}),
            });
            const requestInit = (includeUsage: boolean): RequestInit => ({
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
              },
              body: requestBody(includeUsage),
              signal: combined,
            });

            let response = await fetch(apiUrl, requestInit(includeStreamUsage));
            if (!response.ok && response.status === 400 && includeStreamUsage) {
              const text = await response.text();
              if (/stream_options/i.test(text)) {
                // Upstream rejects stream_options (non-OpenAI-compatible gateway);
                // retry once without it. Usage stays null in that case.
                includeStreamUsage = false;
                response = await fetch(apiUrl, requestInit(false));
              } else {
                throw new Error(`LLM API error: ${response.status} ${text}`);
              }
            }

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
                    collectedUsage = parsed.usage;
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
            try { reader?.cancel().catch(() => {}); } catch { /* ignore */ }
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
    // Getter: usage arrives in the final SSE chunk, so a construction-time
    // snapshot would always be null.
    get usage() { return collectedUsage; },
  };
}
