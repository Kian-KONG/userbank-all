import test from 'node:test';
import assert from 'node:assert/strict';

// Force the Bosch AIGC env values for this test file.
process.env.RERANKER_API_URL = 'https://aigc.bosch.com.cn/llmservice/api/v1/rerank';
process.env.RERANKER_MODEL = 'qwen3-rerank';
process.env.RERANKER_API_KEY = 'test-key';

const { rerank } = await import('../../src/modules/chat/reranker.client.js');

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

function makeOkResponse(results: Array<{ index: number; relevance_score: number }>): Response {
  return new Response(JSON.stringify({ results }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

test('rerank posts to the configured URL with the configured model', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return makeOkResponse([{ index: 1, relevance_score: 0.9 }]);
  }, async () => {
    await rerank('what is a reranker', ['doc1', 'doc2', 'doc3'], 2);
  });

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    'https://aigc.bosch.com.cn/llmservice/api/v1/rerank',
  );
  const body = JSON.parse(calls[0].init.body as string);
  assert.equal(body.model, 'qwen3-rerank');
  assert.equal(body.query, 'what is a reranker');
  assert.deepEqual(body.documents, ['doc1', 'doc2', 'doc3']);
  assert.equal(body.top_n, 2);
});

test('rerank returns results in relevance order', async () => {
  await withMockFetch(async () => {
    return makeOkResponse([
      { index: 2, relevance_score: 0.95 },
      { index: 0, relevance_score: 0.7 },
    ]);
  }, async () => {
    const results = await rerank('q', ['a', 'b', 'c'], 2);
    assert.equal(results.length, 2);
    assert.equal(results[0].index, 2);
    assert.equal(results[0].score, 0.95);
    assert.equal(results[1].index, 0);
  });
});

test('rerank returns empty array on empty input', async () => {
  const results = await rerank('q', [], 4);
  assert.deepEqual(results, []);
});
