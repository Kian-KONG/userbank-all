import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  assertSafeStorageSegment,
  deleteDocumentFiles,
  uploadChunkText,
} from '../../src/modules/knowledge/indexer/oss-storage.js';
import { resolveImportGroupId } from '../../src/modules/knowledge/document.routes.js';
import type { LogtoUser } from '../../src/modules/auth/logto.js';

function writer(orgId: string, accessMode?: 'fixed' | 'all'): LogtoUser {
  return { sub: 'writer-1', orgId, accessMode } as LogtoUser;
}

test('resolveImportGroupId defaults signed-in writers to their own org', () => {
  const result = resolveImportGroupId(writer('org-a'), undefined);
  assert.deepEqual(result, { groupId: 'org-a' });
});

test('resolveImportGroupId rejects cross-tenant groupId for fixed-scope writers', () => {
  const result = resolveImportGroupId(writer('org-a'), 'org-b');
  assert.ok('error' in result);
});

test('resolveImportGroupId allows own org explicitly', () => {
  const result = resolveImportGroupId(writer('org-a'), 'org-a');
  assert.deepEqual(result, { groupId: 'org-a' });
});

test('resolveImportGroupId allows super-org (accessMode=all) to target any group', () => {
  const result = resolveImportGroupId(writer('platform', 'all'), 'org-b');
  assert.deepEqual(result, { groupId: 'org-b' });
});

test('resolveImportGroupId requires groupId on the secret path', () => {
  assert.ok('error' in resolveImportGroupId(undefined, undefined));
  assert.deepEqual(resolveImportGroupId(undefined, 'org-b'), { groupId: 'org-b' });
});

test('assertSafeStorageSegment accepts org ids and uuids', () => {
  assert.equal(assertSafeStorageSegment('local-dev', 'groupId'), 'local-dev');
  assert.equal(assertSafeStorageSegment('36301gqrzxt4', 'groupId'), '36301gqrzxt4');
  assert.equal(
    assertSafeStorageSegment('550e8400-e29b-41d4-a716-446655440000', 'documentId'),
    '550e8400-e29b-41d4-a716-446655440000',
  );
});

test('assertSafeStorageSegment rejects traversal and separators', () => {
  for (const bad of ['..', '.', '../..', 'a/../b', 'a/b', 'a\\b', '', 'a..b', '.hidden', 'a\0b']) {
    assert.throws(() => assertSafeStorageSegment(bad, 'groupId'), /Unsafe groupId/);
  }
});

test('uploadChunkText rejects traversal before touching disk', async () => {
  await assert.rejects(
    uploadChunkText('../../evil', 'doc', 1, 'x'),
    /Unsafe groupId/,
  );
  await assert.rejects(
    uploadChunkText('org-a', '../../evil', 1, 'x'),
    /Unsafe documentId/,
  );
});

test('deleteDocumentFiles cannot escape the storage root', async () => {
  // Create a sentinel outside data/knowledge that a traversal would delete.
  const sentinelDir = mkdtempSync(join(tmpdir(), 'oss-sentinel-'));
  const sentinel = join(sentinelDir, 'keep.txt');
  writeFileSync(sentinel, 'keep');
  try {
    await assert.rejects(
      deleteDocumentFiles('org-a', `../../../../../../..${sentinelDir}`),
      /Unsafe documentId/,
    );
    assert.ok(existsSync(sentinel));
  } finally {
    rmSync(sentinelDir, { recursive: true, force: true });
  }
});

test('deleteDocumentFiles only removes the targeted document directory', async () => {
  const groupId = `test-org-${Date.now()}`;
  const base = join(process.cwd(), 'data', 'knowledge', 'knowledge', groupId);
  mkdirSync(join(base, 'doc-a', 'chunks'), { recursive: true });
  mkdirSync(join(base, 'doc-b', 'chunks'), { recursive: true });
  writeFileSync(join(base, 'doc-a', 'chunks', 'page_001.txt'), 'a');
  writeFileSync(join(base, 'doc-b', 'chunks', 'page_001.txt'), 'b');
  try {
    await deleteDocumentFiles(groupId, 'doc-a');
    assert.ok(!existsSync(join(base, 'doc-a')));
    assert.ok(existsSync(join(base, 'doc-b', 'chunks', 'page_001.txt')));
  } finally {
    rmSync(join(process.cwd(), 'data', 'knowledge', 'knowledge', groupId), {
      recursive: true,
      force: true,
    });
  }
});
