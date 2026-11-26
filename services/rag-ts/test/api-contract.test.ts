import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BadRequestError } from '../src/core/errors.js';
import { executeTableSql, ingestTable } from '../src/services/tables.js';
import { SECRET, makeApp, makeDeps, searchHit, testConfig } from './helpers.js';

const auth = { 'x-rag-secret': SECRET };
const vector = [0.1, 0.2, 0.3];

test('API client paths return the documented responses without redirects', async (t) => {
  const calls = {
    upsert: 0,
    upsertBatch: 0,
    deleteIndex: 0,
    deleteTable: 0,
  };
  const deps = makeDeps({
    qdrant: {
      upsert: async () => {
        calls.upsert += 1;
        return 'chunk-single';
      },
      upsertBatch: async (inputs) => {
        calls.upsertBatch += 1;
        return inputs.map((input) => input.chunkId!);
      },
      deleteDocument: async () => {
        calls.deleteIndex += 1;
        return 1;
      },
      search: async () => [searchHit()],
      hybridSearch: async () => [searchHit()],
    },
    tables: {
      delete: async () => {
        calls.deleteTable += 1;
        return 1;
      },
    },
  });
  const app = await makeApp({ deps });
  t.after(async () => app.close());

  const health = await app.inject({ method: 'GET', url: '/health' });
  assert.equal(health.statusCode, 200);

  const embedding = await app.inject({
    method: 'POST',
    url: '/api/v1/embeddings',
    headers: auth,
    payload: { texts: ['hello'] },
  });
  assert.equal(embedding.statusCode, 200);
  assert.equal(embedding.json().embeddings.length, 1);

  const rerank = await app.inject({
    method: 'POST',
    url: '/api/v1/rerank',
    headers: auth,
    payload: { query: 'hello', documents: ['hello world'] },
  });
  assert.equal(rerank.statusCode, 200);
  assert.equal(rerank.json().results.length, 1);

  const chunk = await app.inject({
    method: 'POST',
    url: '/api/v1/index/chunk',
    headers: auth,
    payload: {
      group_id: 'org-1', document_id: 'doc-1', page_number: 1,
      text: 'hello', vector,
    },
  });
  assert.equal(chunk.statusCode, 200);

  const batch = await app.inject({
    method: 'POST',
    url: '/api/v1/index/batch',
    headers: auth,
    payload: {
      group_id: 'org-1', document_id: 'doc-1',
      chunks: [{ chunk_id: 'c1', page_number: 1, text: 'hello', vector }],
    },
  });
  assert.equal(batch.statusCode, 200);

  const retrieve = await app.inject({
    method: 'POST',
    url: '/api/v1/retrieve',
    headers: auth,
    payload: { query: 'hello', group_id: 'org-1' },
  });
  assert.equal(retrieve.statusCode, 200);
  assert.deepEqual(retrieve.json().chunks, ['A relevant passage']);

  const search = await app.inject({
    method: 'POST',
    url: '/api/v1/search',
    headers: auth,
    payload: { query: 'hello', collection: 'org-1' },
  });
  assert.equal(search.statusCode, 200);

  const vision = await app.inject({
    method: 'POST',
    url: '/api/v1/vision/describe-pages',
    headers: auth,
    payload: { pages: [{ page_number: 1, image_base64: 'AA==' }] },
  });
  assert.equal(vision.statusCode, 200);
  assert.deepEqual(vision.json().descriptions, ['page 1']);

  const ingest = await app.inject({
    method: 'POST',
    url: '/api/v1/tables/ingest',
    headers: auth,
    payload: { group_id: 'org-1', document_id: 'doc-1', rows: [{ q: 'Q1' }] },
  });
  assert.equal(ingest.statusCode, 200);

  const query = await app.inject({
    method: 'POST',
    url: '/api/v1/tables/query',
    headers: auth,
    payload: { group_id: 'org-1', query: 'how many?' },
  });
  assert.equal(query.statusCode, 200);
  assert.deepEqual(query.json().rows, [[1]]);

  const deleteIndex = await app.inject({
    method: 'DELETE',
    url: '/api/v1/index/org-1/doc-1',
    headers: auth,
  });
  assert.equal(deleteIndex.statusCode, 200);
  assert.deepEqual(deleteIndex.json(), { deleted_count: 1 });

  const deleteTable = await app.inject({
    method: 'DELETE',
    url: '/api/v1/tables/org-1/doc-1',
    headers: auth,
  });
  assert.equal(deleteTable.statusCode, 200);
  assert.deepEqual(deleteTable.json(), { deleted: 1 });

  assert.deepEqual(calls, { upsert: 1, upsertBatch: 1, deleteIndex: 1, deleteTable: 1 });
});

test('protected routes return exactly the legacy unauthorized body', async (t) => {
  const app = await makeApp();
  t.after(async () => app.close());
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/retrieve',
    payload: {},
  });
  assert.equal(response.statusCode, 401);
  assert.equal(response.body, '{"detail":"Unauthorized"}');
});

test('health and readiness stay public when a secret is configured', async (t) => {
  const app = await makeApp({ config: testConfig() });
  t.after(async () => app.close());
  assert.equal((await app.inject({ method: 'GET', url: '/health' })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/health' })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/health/ready' })).statusCode, 200);
});

test('readiness is cached, expires, and redacts probe failures', async (t) => {
  let now = 1_000;
  const probes: string[] = [];
  const app = await makeApp({
    clock: () => now,
    readyProbeTtlMs: 100,
    deps: makeDeps({
      qdrant: { ping: async () => { probes.push('qdrant'); } },
      embedding: { probe: async () => { probes.push('embedding'); } },
      reranker: { probe: async () => { probes.push('reranker'); } },
    }),
  });
  t.after(async () => app.close());

  assert.equal((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode, 200);
  assert.equal(probes.length, 3);
  now += 101;
  assert.equal((await app.inject({ method: 'GET', url: '/health/ready' })).statusCode, 200);
  assert.equal(probes.length, 6);

  const failed = await makeApp({
    deps: makeDeps({
      embedding: { probe: async () => { throw new Error('secret internal detail'); } },
    }),
  });
  t.after(async () => failed.close());
  const degraded = await failed.inject({ method: 'GET', url: '/health/ready' });
  assert.equal(degraded.statusCode, 503);
  assert.equal(degraded.json().checks.embedding, 'unavailable');
  assert.equal(degraded.body.includes('secret'), false);
});

test('concurrent readiness requests share one in-flight probe set', async (t) => {
  let releaseProbe: () => void = () => undefined;
  const probeGate = new Promise<void>((resolve) => {
    releaseProbe = resolve;
  });
  const probes: string[] = [];
  const app = await makeApp({
    deps: makeDeps({
      qdrant: { ping: async () => { probes.push('qdrant'); await probeGate; } },
      embedding: { probe: async () => { probes.push('embedding'); await probeGate; } },
      reranker: { probe: async () => { probes.push('reranker'); await probeGate; } },
    }),
  });
  t.after(async () => app.close());

  const first = app.inject({ method: 'GET', url: '/health/ready' });
  const second = app.inject({ method: 'GET', url: '/health/ready' });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.deepEqual(probes.sort(), ['embedding', 'qdrant', 'reranker']);
  releaseProbe();

  const responses = await Promise.all([first, second]);
  assert.deepEqual(responses.map((response) => response.statusCode), [200, 200]);
  assert.deepEqual(probes.sort(), ['embedding', 'qdrant', 'reranker']);
});

test('malformed JSON and schema failures return normalized 400 responses', async (t) => {
  const app = await makeApp();
  t.after(async () => app.close());

  const malformed = await app.inject({
    method: 'POST',
    url: '/api/v1/embeddings',
    headers: { ...auth, 'content-type': 'application/json' },
    payload: '{',
  });
  assert.equal(malformed.statusCode, 400);
  assert.equal(typeof malformed.json().detail, 'string');

  const invalid = await app.inject({
    method: 'POST',
    url: '/api/v1/retrieve',
    headers: auth,
    payload: { query: 42, group_id: 'org-1' },
  });
  assert.equal(invalid.statusCode, 400);
  assert.match(invalid.json().detail, /query/);
});

test('infrastructure failures are normalized to safe 502 responses', async (t) => {
  const deps = makeDeps({
    embedding: {
      embed: async () => { throw new Error('api-key=super-secret'); },
    },
  });
  const app = await makeApp({ deps });
  t.after(async () => app.close());

  const embedding = await app.inject({
    method: 'POST',
    url: '/api/v1/embeddings',
    headers: auth,
    payload: { texts: ['hello'] },
  });
  assert.equal(embedding.statusCode, 502);
  assert.deepEqual(embedding.json(), { detail: 'embedding failed' });

  const retrieve = await app.inject({
    method: 'POST',
    url: '/api/v1/retrieve',
    headers: auth,
    payload: { query: 'hello', group_id: 'org-1' },
  });
  assert.equal(retrieve.statusCode, 502);
  assert.deepEqual(retrieve.json(), { detail: 'retrieve failed' });
  assert.equal(retrieve.body.includes('super-secret'), false);
});

test('batch embedding fills only missing vectors with one embedding call and one upsert', async (t) => {
  let embedCalls = 0;
  let embeddedTexts: string[] = [];
  let inputType: string | undefined;
  let upsertCalls = 0;
  let submitted: Array<{ chunkId?: string | null; vector: number[] }> = [];
  const app = await makeApp({
    deps: makeDeps({
      embedding: {
        embed: async (texts, _model, type) => {
          embedCalls += 1;
          embeddedTexts = texts;
          inputType = type;
          return texts.map(() => [0.4, 0.5, 0.6]);
        },
      },
      qdrant: {
        upsertBatch: async (inputs) => {
          upsertCalls += 1;
          submitted = inputs;
          return inputs.map((input) => input.chunkId!);
        },
      },
    }),
  });
  t.after(async () => app.close());

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/index/batch',
    headers: auth,
    payload: {
      group_id: 'org-1', document_id: 'doc-1',
      chunks: [
        { chunk_id: 'c1', page_number: 1, text: 'already embedded', vector },
        { chunk_id: 'c2', page_number: 2, text: 'needs embedding', vector: null },
        { chunk_id: 'c3', page_number: 3, text: 'also needs embedding' },
      ],
    },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json().chunk_ids, ['c1', 'c2', 'c3']);
  assert.equal(embedCalls, 1);
  assert.equal(inputType, 'document');
  assert.deepEqual(embeddedTexts, ['needs embedding', 'also needs embedding']);
  assert.equal(upsertCalls, 1);
  assert.deepEqual(submitted.map((item) => item.chunkId), ['c1', 'c2', 'c3']);
  assert.deepEqual(submitted.map((item) => item.vector), [
    vector,
    [0.4, 0.5, 0.6],
    [0.4, 0.5, 0.6],
  ]);
});

test('survey ingestion rejects invalid cluster values', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  try {
    const config = testConfig({ TABLES_DIR: tmp });
    await assert.rejects(
      ingestTable(config, {
        groupId: 'org-1',
        documentId: 'doc-1',
        rows: [{ question: 'Age', option: '25-34', country: 'Japan', cluster: 'not-a-number' }],
      }),
      (error: unknown) => error instanceof BadRequestError && /cluster/.test(error.message),
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('generic ingestion turns invalid excel_row values into null', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  const config = testConfig({ TABLES_DIR: tmp });
  try {
    await ingestTable(config, {
      groupId: 'org-1',
      documentId: 'doc-1',
      rows: [
        { sheet: 'S', excel_row: 2, Region: 'EU' },
        { sheet: 'S', excel_row: 'oops', Region: 'US' },
      ],
      tableKind: 'generic',
    });
    const result = await executeTableSql(config, {
      groupId: 'org-1',
      documentIds: ['doc-1'],
      sql: 'SELECT Region, excel_row FROM data ORDER BY Region',
      limit: 50,
      tableKind: 'generic',
    });
    assert.deepEqual(result.columns, ['Region', 'excel_row']);
    assert.deepEqual(result.rows, [['EU', 2], ['US', null]]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('batch validation rejects bad input before embedding or Qdrant calls', async (t) => {
  let embeddings = 0;
  let upserts = 0;
  const app = await makeApp({
    deps: makeDeps({
      embedding: { embed: async (texts) => { embeddings += 1; return texts.map(() => vector); } },
      qdrant: { upsertBatch: async (inputs) => { upserts += 1; return inputs.map((input) => input.chunkId!); } },
    }),
  });
  t.after(async () => app.close());

  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/index/batch',
    headers: auth,
    payload: {
      group_id: 'org-1', document_id: 'doc-1',
      chunks: [
        { chunk_id: 'c1', page_number: 1, text: 'ok', vector },
        { chunk_id: 'c2', page_number: 2, text: 'bad', vector: [0.1] },
      ],
    },
  });
  assert.equal(response.statusCode, 400);
  assert.match(response.json().detail, /dimension/);
  assert.equal(embeddings, 0);
  assert.equal(upserts, 0);
});
