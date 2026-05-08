import { env } from '../../config/env.js';
import { requestStream } from '../../plugins/httpClient.js';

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

export async function* complete(
  messages: LLMMessage[],
): AsyncGenerator<string> {
  const body = JSON.stringify({
    model: env.LLM_MODEL,
    messages,
    stream: true,
  });

  const stream = await requestStream(env.LLM_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.LLM_API_KEY}`,
    },
    body,
    timeout: 120_000,
  });

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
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
        if (jsonStr === '[DONE]') return;

        try {
          const parsed = JSON.parse(jsonStr) as LLMChunk;
          const content = parsed.choices?.[0]?.delta?.content;
          if (content) {
            yield content;
          }
        } catch {
          // skip malformed lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
