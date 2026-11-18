import test from 'node:test';
import assert from 'node:assert/strict';

process.env.LLM_API_URL = 'https://llm.test/v1/chat/completions';
process.env.LLM_MODEL = 'test-model';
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
  return new Response(events.join('\n') + '\n', {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  });
}

async function drain(stream: ReadableStream<string>): Promise<string[]> {
  const reader = stream.getReader();
  const chunks: string[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return chunks;
}

const USAGE = { prompt_tokens: 12, completion_tokens: 34, total_tokens: 46 };

test('streamChat requests stream_options.include_usage and exposes usage after the stream ends', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return makeSseResponse([
      'data: {"choices":[{"delta":{"content":"hi"},"finish_reason":null}]}',
      'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":34,"total_tokens":46}}',
      'data: [DONE]',
    ]);
  }, async () => {
    const result = complete([{ role: 'user', content: 'hello' }]);
    // Construction-time snapshot would be null; the getter must stay live.
    assert.equal(result.usage, null);
    const chunks = await drain(result.stream);
    assert.deepEqual(chunks, ['hi']);
    assert.deepEqual(result.usage, USAGE);
    result.abort();
  });

  assert.equal(calls.length, 1);
  const body = JSON.parse(calls[0].init.body as string);
  assert.deepEqual(body.stream_options, { include_usage: true });
});

test('streamChat retries without stream_options when upstream rejects it with 400', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    const body = JSON.parse((init?.body as string) ?? '{}');
    if (body.stream_options) {
      return new Response('{"error":{"message":"Unknown parameter: stream_options"}}', { status: 400 });
    }
    return makeSseResponse([
      'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":null}]}',
      'data: [DONE]',
    ]);
  }, async () => {
    const result = complete([{ role: 'user', content: 'hello' }]);
    const chunks = await drain(result.stream);
    assert.deepEqual(chunks, ['ok']);
    assert.equal(result.usage, null);
    result.abort();
  });

  assert.equal(calls.length, 2);
  const first = JSON.parse(calls[0].init.body as string);
  const second = JSON.parse(calls[1].init.body as string);
  assert.deepEqual(first.stream_options, { include_usage: true });
  assert.equal('stream_options' in second, false);
});

test('streamChat does not retry on unrelated 400 errors', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response('{"error":{"message":"invalid model"}}', { status: 400 });
  }, async () => {
    const result = complete([{ role: 'user', content: 'hello' }]);
    await assert.rejects(drain(result.stream), /LLM API error: 400/);
    result.abort();
  });
  assert.equal(calls.length, 1);
});

test('cancelling the consumer stream aborts the upstream fetch', async () => {
  let upstreamSignal: AbortSignal | undefined;
  let fetchStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => { fetchStarted = resolve; });

  await withMockFetch(async (_url, init) => {
    upstreamSignal = init?.signal ?? undefined;
    fetchStarted?.();
    // Never-ending upstream body: only an abort can stop it.
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(
          'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":null}]}\n',
        ));
      },
    });
    return new Response(body, { status: 200 });
  }, async () => {
    const result = complete([{ role: 'user', content: 'hello' }]);
    const reader = result.stream.getReader();
    const first = await reader.read();
    assert.equal(first.value, 'partial');
    await started;
    assert.equal(upstreamSignal?.aborted, false);

    await reader.cancel();
    assert.equal(upstreamSignal?.aborted, true);
  });
});