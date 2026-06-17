import test from 'node:test';
import assert from 'node:assert/strict';

// Force the Bosch AIGC env values for this test file.
process.env.LLM_API_URL = 'https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions';
process.env.LLM_MODEL = 'deepseek-v4-pro';
process.env.LLM_API_KEY = 'test-key';

const { complete } = await import('../../src/modules/chat/llm.client.js');

interface CapturedCall {
  url: string;
  init: RequestInit;
}

async function withMockFetch(
  mockFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  run: () => Promise<void>,
): Promise<void> {
  const original = globalThis.fetch;
  (globalThis as { fetch: typeof fetch }).fetch = mockFetch as typeof fetch;
  try {
    await run();
  } finally {
    (globalThis as { fetch: typeof fetch }).fetch = original;
  }
}

function makeSseResponse(events: string[]): Response {
  const body = events.join('\n') + '\n';
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

test('complete posts to the configured LLM URL with the configured model and streams chunks', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return makeSseResponse([
      'data: {"choices":[{"delta":{"content":"hello"},"finish_reason":null}]}',
      'data: {"choices":[{"delta":{"content":" world"},"finish_reason":null}]}',
      'data: [DONE]',
    ]);
  }, async () => {
    const result = complete([{ role: 'user', content: 'hi' }]);
    const reader = result.stream.getReader();
    const chunks: string[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    result.abort();
    assert.deepEqual(chunks, ['hello', ' world']);
  });

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    'https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions',
  );
  const body = JSON.parse(calls[0].init.body as string);
  assert.equal(body.model, 'deepseek-v4-pro');
  assert.equal(body.stream, true);
  assert.deepEqual(body.messages, [{ role: 'user', content: 'hi' }]);
});
