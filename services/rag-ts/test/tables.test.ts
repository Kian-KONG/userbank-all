import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BadRequestError, NotFoundError } from '../src/core/errors.js';
import {
  deleteTable,
  executeTableSql,
  ingestTable,
  queryTable,
  validateSql,
} from '../src/services/tables.js';
import { testConfig } from './helpers.js';

test('SQL validation rejects unsafe statements and replacement scans', () => {
  const rejected = [
    "SELECT * FROM '/etc/hosts'",
    "SELECT * FROM parquet_scan('/x')",
    "SELECT * FROM survey JOIN '/etc/hosts' h ON true",
    'DROP TABLE survey',
    'SELECT 1; SELECT 2',
    'SET enable_external_access=true',
  ];
  for (const sql of rejected) {
    assert.throws(() => validateSql(sql, 50), /disallowed|multiple|only SELECT/);
  }
});

test('SQL validation accepts survey and generic read-only queries', () => {
  assert.match(
    validateSql("SELECT option, value FROM survey WHERE country = 'Japan'", 50),
    /SELECT option, value FROM survey/,
  );
  assert.match(
    validateSql("WITH t AS (SELECT * FROM survey WHERE metric = 'pct') SELECT * FROM t", 50),
    /^SELECT \* FROM \(WITH t/,
  );
  assert.match(
    validateSql("SELECT * FROM data WHERE Region = 'EU'", 50),
    /FROM data WHERE Region/,
  );
});

test('multiple generic extra tables are merged into one queryable data view', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  const config = testConfig({ TABLES_DIR: tmp });
  try {
    const result = await ingestTable(config, {
      groupId: 'org-1',
      documentId: 'mixed',
      rows: [{ question: 'Q1', option: 'A', country: 'Japan', metric: 'pct', value: 0.5 }],
      extraTables: [
        { rows: [{ Region: 'EU', amount: 1 }], table_kind: 'generic' },
        { rows: [{ Region: 'US', amount: 2 }], table_kind: 'generic' },
      ],
    });
    assert.equal(result.extra_row_count, 2);

    const query = await executeTableSql(config, {
      groupId: 'org-1',
      documentIds: ['mixed'],
      sql: 'SELECT Region, amount FROM data ORDER BY Region',
      limit: 50,
      tableKind: 'generic',
    });
    assert.deepEqual(query.columns, ['Region', 'amount']);
    assert.deepEqual(query.rows, [['EU', 1], ['US', 2]]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('re-ingest replaces removed generic extras and a failed re-ingest preserves previous data', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  const config = testConfig({ TABLES_DIR: tmp });
  try {
    await ingestTable(config, {
      groupId: 'org-1',
      documentId: 'mixed',
      rows: [{ question: 'Q1' }],
      extraTables: [
        { rows: [{ Region: 'EU', amount: 1 }], table_kind: 'generic' },
        { rows: [{ Region: 'US', amount: 2 }], table_kind: 'generic' },
      ],
    });

    await ingestTable(config, {
      groupId: 'org-1',
      documentId: 'mixed',
      rows: [{ question: 'Q2' }],
      extraTables: [{ rows: [{ Region: 'Japan', amount: 3 }], table_kind: 'generic' }],
    });
    const replaced = await executeTableSql(config, {
      groupId: 'org-1',
      documentIds: ['mixed'],
      sql: 'SELECT Region, amount FROM data',
      limit: 50,
      tableKind: 'generic',
    });
    assert.deepEqual(replaced.rows, [['Japan', 3]]);

    await assert.rejects(ingestTable(config, {
      groupId: 'org-1',
      documentId: 'mixed',
      rows: [{ question: 'Q3', cluster: 'bad' }],
      extraTables: [{ rows: [{ Region: 'China', amount: 4 }], table_kind: 'generic' }],
    }));
    const preserved = await executeTableSql(config, {
      groupId: 'org-1',
      documentIds: ['mixed'],
      sql: 'SELECT Region, amount FROM data',
      limit: 50,
      tableKind: 'generic',
    });
    assert.deepEqual(preserved.rows, [['Japan', 3]]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('generated SQL is repaired exactly once after an execution failure', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  const config = testConfig({ TABLES_DIR: tmp });
  const originalFetch = globalThis.fetch;
  const payloads: string[] = [];
  let calls = 0;
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    payloads.push(String(init?.body ?? ''));
    const sql = calls === 1 ? 'SELECT missing FROM data' : 'SELECT Region FROM data';
    return new Response(JSON.stringify({ choices: [{ message: { content: sql } }] }), { status: 200 });
  };
  try {
    await ingestTable(config, {
      groupId: 'org-1',
      documentId: 'table-1',
      rows: [{ Region: 'EU' }],
      tableKind: 'generic',
    });
    const result = await queryTable(config, {
      groupId: 'org-1',
      question: 'Which region?',
      tableKind: 'generic',
    });
    assert.equal(calls, 2);
    assert.equal(result.repaired, true);
    assert.deepEqual(result.rows, [['EU']]);
    assert.match(payloads[1] ?? '', /previous SQL failed/);
  } finally {
    globalThis.fetch = originalFetch;
    await rm(tmp, { recursive: true, force: true });
  }
});

test('caller-supplied SQL is not repaired', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  const config = testConfig({ TABLES_DIR: tmp });
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('fetch must not be called');
  };
  try {
    await ingestTable(config, {
      groupId: 'org-1',
      documentId: 'table-1',
      rows: [{ Region: 'EU' }],
      tableKind: 'generic',
    });
    await assert.rejects(queryTable(config, {
      groupId: 'org-1',
      question: 'Which region?',
      sql: 'SELECT missing FROM data',
      documentId: 'table-1',
      tableKind: 'generic',
    }));
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    await rm(tmp, { recursive: true, force: true });
  }
});

test('an explicit missing document uses the table-not-found validation response', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  const config = testConfig({ TABLES_DIR: tmp });
  try {
    await assert.rejects(
      queryTable(config, {
        groupId: 'org-1',
        documentId: 'missing',
        question: 'anything',
        sql: 'SELECT 1',
      }),
      (error: unknown) => error instanceof BadRequestError && /table not found for the retrieved document/.test(error.message),
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('a missing organization table returns the no-table response', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  const config = testConfig({ TABLES_DIR: tmp });
  try {
    await assert.rejects(
      queryTable(config, {
        groupId: 'missing-org',
        question: 'anything',
        sql: 'SELECT 1',
      }),
      (error: unknown) => error instanceof NotFoundError && /no table for this organization/.test(error.message),
    );
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('deleting a missing table returns zero', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'rag-ts-table-'));
  const config = testConfig({ TABLES_DIR: tmp });
  try {
    assert.equal(await deleteTable(config, 'org-1', 'missing'), 0);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
