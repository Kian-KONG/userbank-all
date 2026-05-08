import { env } from '../../config/env.js';

interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface LLMChunk {
  choices: {
    delta: { content?: string };
    finish_reason: string | null;
  }[];
}

interface LLMStreamResult {
  stream: ReadableStream<string>;
  abort: () => void;
}

export function complete(messages: LLMMessage[]): LLMStreamResult {
  const abortController = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    abortController.abort(new Error('LLM request timeout after 120s'));
  }, 120_000);

  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let cleanup = false;

  function finalize() {
    if (cleanup) return;
    cleanup = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    try { reader?.releaseLock(); } catch { /* already released */ }
  }

  const stream = new ReadableStream<string>({
    async start(controller) {
      try {
        const response = await fetch(env.LLM_API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${env.LLM_API_KEY}`,
          },
          body: JSON.stringify({
            model: env.LLM_MODEL,
            messages,
            stream: true,
          }),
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
            if (!trimmed || !trimmed.startsWith('data: ')) continue;
            const jsonStr = trimmed.slice(6);
            if (jsonStr === '[DONE]') {
              controller.close();
              return;
            }

            try {
              const parsed = JSON.parse(jsonStr) as LLMChunk;
              const content = parsed.choices?.[0]?.delta?.content;
              if (content && content.trim().length > 0) {
                controller.enqueue(content);
              }
            } catch {
              // skip malformed lines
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
  };
}
