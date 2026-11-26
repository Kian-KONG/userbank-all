import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';

// Force env values before importing the service (env is parsed at import time).
process.env.RAG_SERVICE_URL = 'http://rag.test:8760';
process.env.EMBEDDING_MODEL = 'test-embedding';
process.env.VECTOR_STORE_DIMENSION = '2';

const { importPreembeddedKnowledgeChunks } = await import(
  '../../src/modules/knowledge/knowledge-import.service.js'
);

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

function mockPool(): Pool {
  return {
    async query(sql: string) {
      if (/^SELECT/.test(sql.trim())) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Pool;
}

test('importPreembeddedKnowledgeChunks passes extra_tables through to RAG ingest', async () => {
  const groupId = `test-import-org-${Date.now()}`;
  const documentId = 'doc-extra-1';
  const calls: CapturedCall[] = [];
  let result: Awaited<ReturnType<typeof importPreembeddedKnowledgeChunks>> | undefined;

  try {
    await withMockFetch(async (url, init) => {
      const target = String(url);
      calls.push({ url: target, init: init ?? {} });
      if (target.endsWith('/api/v1/index/batch')) {
        return jsonResponse({ indexed: 1, chunk_ids: ['c1'] });
      }
      if (target.endsWith('/api/v1/tables/ingest')) {
        return jsonResponse({
          document_id: documentId,
          row_count: 4,
          catalog_count: 1,
          extra_row_count: 9,
        });
      }
      throw new Error(`Unexpected fetch: ${target}`);
    }, async () => {
      result = await importPreembeddedKnowledgeChunks(
        mockPool(),
        groupId,
        {
          embedding_model: 'test-embedding',
          dimensions: 2,
          filename: 'survey.xlsx',
          document_id: documentId,
          reset_document: true,
          has_sql_table: true,
        },
        [{ id: 'c1', text: 'chunk text', embedding: [0.1, 0.2] }],
        {
          rows: [{ q: 'Q1', pct: 0.4 }],
          catalog: [{ question: 'Q1' }],
          table_kind: 'survey',
          schema_text: 'CREATE TABLE survey (...)',
          extra_tables: [
            {
              rows: [{ region: 'CN', n: 9 }],
              catalog: [{ column: 'region' }],
              table_kind: 'generic',
              schema_text: 'CREATE TABLE sheet2 (...)',
            },
          ],
        },
      );
    });

    const ingestCall = calls.find((call) => call.url.endsWith('/api/v1/tables/ingest'));
    assert.ok(ingestCall, 'expected a tables/ingest call');
    const body = JSON.parse(ingestCall!.init.body as string);
    assert.equal(body.group_id, groupId);
    assert.equal(body.document_id, documentId);
    assert.equal(body.table_kind, 'survey');
    assert.deepEqual(body.extra_tables, [
      {
        rows: [{ region: 'CN', n: 9 }],
        catalog: [{ column: 'region' }],
        table_kind: 'generic',
        schema_text: 'CREATE TABLE sheet2 (...)',
      },
    ]);

    assert.equal(result!.tableRows, 4);
    assert.equal(result!.extraTableRows, 9);
    assert.equal(result!.indexed, 1);
  } finally {
    rmSync(join(process.cwd(), 'data', 'knowledge', 'knowledge', groupId), {
      recursive: true,
      force: true,
    });
  }
});

test('importPreembeddedKnowledgeChunks reports zero extra rows without extra_tables', async () => {
  const groupId = `test-import-org-${Date.now()}-plain`;
  const documentId = 'doc-plain-1';
  let result: Awaited<ReturnType<typeof importPreembeddedKnowledgeChunks>> | undefined;

  try {
    await withMockFetch(async (url) => {
      const target = String(url);
      if (target.endsWith('/api/v1/index/batch')) {
        return jsonResponse({ indexed: 1, chunk_ids: ['c1'] });
      }
      if (target.endsWith('/api/v1/tables/ingest')) {
        return jsonResponse({ document_id: documentId, row_count: 2, catalog_count: 0 });
      }
      throw new Error(`Unexpected fetch: ${target}`);
    }, async () => {
      result = await importPreembeddedKnowledgeChunks(
        mockPool(),
        groupId,
        {
          embedding_model: 'test-embedding',
          dimensions: 2,
          filename: 'plain.xlsx',
          document_id: documentId,
          reset_document: true,
        },
        [{ id: 'c1', text: 'chunk text', embedding: [0.1, 0.2] }],
        { rows: [{ a: 1 }] },
      );
    });

    assert.equal(result!.tableRows, 2);
    assert.equal(result!.extraTableRows, 0);
  } finally {
    rmSync(join(process.cwd(), 'data', 'knowledge', 'knowledge', groupId), {
      recursive: true,
      force: true,
    });
  }
});