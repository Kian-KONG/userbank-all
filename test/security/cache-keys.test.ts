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

test('RAG cache key is partitioned by group persona and version', () => {
  const qHash = 'abc123';

  const k1 = buildRAGCacheKey(qHash, 'org-a', 1, 'persona-1');
  const k2 = buildRAGCacheKey(qHash, 'org-b', 1, 'persona-1');
  const k3 = buildRAGCacheKey(qHash, 'org-a', 1, 'persona-2');
  const k4 = buildRAGCacheKey(qHash, 'org-a', 1);
  const k5 = buildRAGCacheKey(qHash, 'org-a', 2, 'persona-1');

  assert.notEqual(k1, k2);
  assert.notEqual(k1, k3);
  assert.notEqual(k1, k4);
  assert.notEqual(k1, k5);
  assert.ok(k4.includes('global'));
  assert.equal(k1, 'rag:org-a:persona-1:v1:abc123');
  assert.equal(k5, 'rag:org-a:persona-1:v2:abc123');
});

test('native doc chunk cache key is partitioned by group and version', () => {
  const a = buildNativeDocChunksCacheKey('org-a', 1);
  const b = buildNativeDocChunksCacheKey('org-b', 1);
  const c = buildNativeDocChunksCacheKey('org-a', 2);

  assert.notEqual(a, b);
  assert.notEqual(a, c);
  assert.equal(a, 'native:doc-chunks:org-a:1');
});
