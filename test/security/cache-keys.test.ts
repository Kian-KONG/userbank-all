import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEmbeddingCacheKey,
  buildRAGCacheKey,
  buildNativeDocChunksCacheKey,
} from '../../src/modules/chat/cache.js';

test('embedding cache key is deterministic for same input', () => {
  const a = buildEmbeddingCacheKey('hello world');
  const b = buildEmbeddingCacheKey('hello world');
  assert.equal(a, b);
  assert.ok(a.startsWith('emb:'));
});

test('RAG cache key is partitioned by group and persona scope', () => {
  const qHash = 'abc123';

  const k1 = buildRAGCacheKey(qHash, 'org-a', 'persona-1');
  const k2 = buildRAGCacheKey(qHash, 'org-b', 'persona-1');
  const k3 = buildRAGCacheKey(qHash, 'org-a', 'persona-2');
  const k4 = buildRAGCacheKey(qHash, 'org-a');

  assert.notEqual(k1, k2);
  assert.notEqual(k1, k3);
  assert.notEqual(k1, k4);
  assert.ok(k4.includes('global'));
});

test('native doc chunk cache key is partitioned by group user and version', () => {
  const a = buildNativeDocChunksCacheKey('org-a', 'user-1', 1);
  const b = buildNativeDocChunksCacheKey('org-b', 'user-1', 1);

  assert.notEqual(a, b);
  assert.equal(a, 'native:doc-chunks:org-a:user-1:1');
});
