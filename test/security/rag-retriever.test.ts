import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkContentPreview } from '../../src/modules/knowledge/chunk-content.js';
import { toPgVector } from '../../src/modules/knowledge/pg-vector.js';
import { buildNativeDocChunksCacheKey } from '../../src/modules/chat/cache.js';
import { buildConversationRagCacheKey } from '../../src/modules/knowledge/knowledge-cache.js';

test('chunkContentPreview truncates long content for DB storage', () => {
  const long = 'x'.repeat(500);
  assert.equal(chunkContentPreview(long).length, 200);
  assert.equal(chunkContentPreview('short'), 'short');
});

test('toPgVector formats embedding arrays for PostgreSQL', () => {
  assert.equal(toPgVector([1, 2.5, 3]), '[1,2.5,3]');
});

test('native doc chunk cache key is partitioned by group user and version', () => {
  const a = buildNativeDocChunksCacheKey('org-a', 'user-1', 3);
  const b = buildNativeDocChunksCacheKey('org-b', 'user-1', 3);
  const c = buildNativeDocChunksCacheKey('org-a', 'user-2', 3);
  const d = buildNativeDocChunksCacheKey('org-a', 'user-1', 4);

  assert.notEqual(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
  assert.equal(a, 'native:doc-chunks:org-a:user-1:3');
});

test('conversation RAG cache key is scoped per conversation group persona and version', () => {
  const k1 = buildConversationRagCacheKey('conv-1', 'org-a', 1, 'persona-1');
  const k2 = buildConversationRagCacheKey('conv-2', 'org-a', 1, 'persona-1');
  const k3 = buildConversationRagCacheKey('conv-1', 'org-b', 1, 'persona-1');
  const k4 = buildConversationRagCacheKey('conv-1', 'org-a', 2, 'persona-1');

  assert.notEqual(k1, k2);
  assert.notEqual(k1, k3);
  assert.notEqual(k1, k4);
  assert.ok(k1.startsWith('rag:conv:'));
  assert.equal(k1, 'rag:conv:conv-1:org-a:persona-1:v1');
});
