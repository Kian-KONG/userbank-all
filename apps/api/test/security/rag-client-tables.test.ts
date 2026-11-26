import test from 'node:test';
import assert from 'node:assert/strict';

// Force RAG env values for this test file before importing the client.
process.env.RAG_SERVICE_URL = 'http://rag.test:8760';
process.env.RAG_INTERNAL_SECRET = 'test-rag-secret';

const { ragIngestTable, ragQueryTable } = await import('../../src/modules/rag/rag.client.js');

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

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

test('ragIngestTable serializes extra_tables and reads extra_row_count', async () => {
  const calls: CapturedCall[] = [];
  let result: Awaited<ReturnType<typeof ragIngestTable>> | undefined;
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return jsonResponse({
      document_id: 'doc-1',
      row_count: 10,
      catalog_count: 2,
      extra_row_count: 7,
    });
  }, async () => {
    result = await ragIngestTable({
      groupId: 'org-a',
      documentId: 'doc-1',
      filename: 'survey.xlsx',
      rows: [{ q: 'Q1', pct: 0.5 }],
      catalog: [{ question: 'Q1' }],
      tableKind: 'survey',
      schemaText: 'CREATE TABLE survey (...)',
      extraTables: [
        {
          rows: [{ region: 'CN', n: 100 }],
          catalog: [{ column: 'region' }],
          tableKind: 'generic',
          schemaText: 'CREATE TABLE sheet2 (...)',
        },
        { rows: [{ x: 1 }] },
      ],
    });
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'http://rag.test:8760/api/v1/tables/ingest');
  const body = JSON.parse(calls[0].init.body as string);
  assert.equal(body.group_id, 'org-a');
  assert.equal(body.document_id, 'doc-1');
  assert.equal(body.table_kind, 'survey');
  assert.equal(body.schema_text, 'CREATE TABLE survey (...)');
  assert.deepEqual(body.extra_tables, [
    {
      rows: [{ region: 'CN', n: 100 }],
      catalog: [{ column: 'region' }],
      table_kind: 'generic',
      schema_text: 'CREATE TABLE sheet2 (...)',
    },
    { rows: [{ x: 1 }], catalog: [] },
  ]);
  assert.deepEqual(result, { rowCount: 10, catalogCount: 2, extraRowCount: 7 });
});

test('ragIngestTable stays backward compatible without extra tables', async () => {
  const calls: CapturedCall[] = [];
  let result: Awaited<ReturnType<typeof ragIngestTable>> | undefined;
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    // Older RAG responses omit extra_row_count entirely.
    return jsonResponse({ document_id: 'doc-1', row_count: 3, catalog_count: 1 });
  }, async () => {
    result = await ragIngestTable({
      groupId: 'org-a',
      documentId: 'doc-1',
      rows: [{ q: 'Q1' }],
    });
  });

  const body = JSON.parse(calls[0].init.body as string);
  assert.deepEqual(body.extra_tables, []);
  assert.deepEqual(result, { rowCount: 3, catalogCount: 1, extraRowCount: 0 });
});

test('ragQueryTable serializes table_kind when provided', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return jsonResponse({ sql: 'SELECT 1', columns: ['n'], rows: [[1]], row_count: 1, repaired: false });
  }, async () => {
    const result = await ragQueryTable({
      groupId: 'org-a',
      query: 'how many?',
      documentIds: ['doc-1', 'doc-2'],
      questions: ['Q1'],
      tableKind: 'generic',
    });
    assert.equal(result.rowCount, 1);
    assert.deepEqual(result.rows, [[1]]);
  });

  assert.equal(calls[0].url, 'http://rag.test:8760/api/v1/tables/query');
  const body = JSON.parse(calls[0].init.body as string);
  assert.equal(body.table_kind, 'generic');
  assert.deepEqual(body.document_ids, ['doc-1', 'doc-2']);
  assert.deepEqual(body.questions, ['Q1']);
});

test('ragQueryTable omits table_kind when the caller has no kind info', async () => {
  const calls: CapturedCall[] = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init: init ?? {} });
    return jsonResponse({ sql: '', columns: [], rows: [], row_count: 0 });
  }, async () => {
    await ragQueryTable({ groupId: 'org-a', query: 'anything' });
  });

  const body = JSON.parse(calls[0].init.body as string);
  assert.equal('table_kind' in body, false);
});