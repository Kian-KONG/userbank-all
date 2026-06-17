import test from 'node:test';
import assert from 'node:assert/strict';

// Force the Bosch AIGC env values for this test file. The local .env may
// otherwise pin to legacy defaults; we want to verify the client honors
// the production defaults.
process.env.EMBEDDING_API_URL = 'https://aigc.bosch.com.cn/llmservice/api/v2/embeddings';
process.env.EMBEDDING_MODEL = 'qwen3-embedding-8b';
process.env.EMBEDDING_API_KEY = 'test-key';

const { embed } = await import('../../src/modules/indexing/embedding.client.js');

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

function makeOkResponse(vectors: number[][]): Response {
  return new Response(
    JSON.stringify({
      data: vectors.map((embedding, index) => ({ embedding, index })),
      model: 'qwen3-embedding-8b',
      usage: { total_tokens: vectors.length },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

test('embed posts to the configured embedding URL with the configured model', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return makeOkResponse([
      Array.from({ length: 4096 }, (_, i) => (i === 0 ? 1 : 0)),
    ]);
  }, async () => {
    await embed(['hello']);
  });

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    'https://aigc.bosch.com.cn/llmservice/api/v2/embeddings',
  );
  const body = JSON.parse(calls[0].init.body as string);
  assert.equal(body.model, 'qwen3-embedding-8b');
  assert.deepEqual(body.input, ['hello']);
});

test('embed sends Authorization header with the configured key', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return makeOkResponse([Array.from({ length: 4096 }, () => 0)]);
  }, async () => {
    await embed(['hi']);
  });

  const headers = calls[0].init.headers as Record<string, string>;
  assert.ok(headers['Authorization'], 'expected Authorization header');
  assert.match(headers['Authorization'], /^Bearer .+/);
});

test('embed returns vectors in input order even when upstream reorders', async () => {
  // Upstream returns indices [2, 0, 1] but input order is [a, b, c].
  const reordered = [
    { index: 2, embedding: [3, 3] },
    { index: 0, embedding: [1, 1] },
    { index: 1, embedding: [2, 2] },
  ];
  await withMockFetch(async () => {
    return new Response(JSON.stringify({ data: reordered }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }, async () => {
    const vectors = await embed(['a', 'b', 'c']);
    assert.equal(vectors?.length, 3);
    assert.deepEqual(vectors?.[0], [1, 1]);
    assert.deepEqual(vectors?.[1], [2, 2]);
    assert.deepEqual(vectors?.[2], [3, 3]);
  });
});
