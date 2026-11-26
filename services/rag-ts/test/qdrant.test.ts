import assert from 'node:assert/strict';
import test from 'node:test';

import { QdrantService, normalizeQdrantUrl } from '../src/services/qdrant.js';
import { testConfig } from './helpers.js';

test('Qdrant loopback URLs are normalized for Node DNS resolution', () => {
  assert.equal(normalizeQdrantUrl('http://localhost:6333/'), 'http://127.0.0.1:6333');
  assert.equal(normalizeQdrantUrl('http://127.0.0.1:6333'), 'http://127.0.0.1:6333');
  assert.equal(normalizeQdrantUrl('http://[::1]:6333/'), 'http://127.0.0.1:6333');
});

test('batch upsert rejects mixed organization IDs before calling Qdrant', async () => {
  let collectionCalls = 0;
  const client = {
    getCollections: async () => {
      collectionCalls += 1;
      return { collections: [] };
    },
  };
  const service = new QdrantService(
    testConfig(),
    client as unknown as import('@qdrant/js-client-rest').QdrantClient,
  );

  await assert.rejects(
    service.upsertBatch([
      { groupId: 'org-1', documentId: 'doc-1', pageNumber: 1, text: 'one', vector: [0.1, 0.2, 0.3] },
      { groupId: 'org-2', documentId: 'doc-2', pageNumber: 1, text: 'two', vector: [0.1, 0.2, 0.3] },
    ]),
    /one group/,
  );
  assert.equal(collectionCalls, 0);
});

test('batch upsert writes dense and BM25 vectors to a hybrid collection', async () => {
  let createCollectionInput: Record<string, unknown> | undefined;
  let upsertInput: Record<string, unknown> | undefined;
  const client = {
    getCollections: async () => ({ collections: [] }),
    createCollection: async (_name: string, input: Record<string, unknown>) => {
      createCollectionInput = input;
      return { status: 'completed' };
    },
    upsert: async (_name: string, input: Record<string, unknown>) => {
      upsertInput = input;
      return { operation_id: 1, status: 'completed' };
    },
  };
  const service = new QdrantService(
    testConfig(),
    client as unknown as import('@qdrant/js-client-rest').QdrantClient,
  );

  assert.deepEqual(await service.upsertBatch([{
    groupId: 'eb-global',
    documentId: 'doc-1',
    pageNumber: 2,
    text: 'EB Global revenue outlook',
    vector: [0.1, 0.2, 0.3],
    chunkId: 'chunk-1',
  }]), ['chunk-1']);
  assert.deepEqual(createCollectionInput, {
    vectors: { dense: { size: 3, distance: 'Cosine' } },
    sparse_vectors: { bm25: { modifier: 'idf' } },
  });
  const points = upsertInput?.points as Array<{
    vector: { dense: number[]; bm25: { indices: number[]; values: number[] } };
  }>;
  assert.equal(upsertInput?.wait, true);
  assert.equal(points.length, 1);
  assert.deepEqual(points[0]?.vector.dense, [0.1, 0.2, 0.3]);
  assert.ok(points[0]?.vector.bm25.indices.length);
  assert.equal(points[0]?.vector.bm25.indices.length, points[0]?.vector.bm25.values.length);
});

test('a missing collection returns no search results', async () => {
  const client = {
    getCollections: async () => ({ collections: [] }),
  };
  const service = new QdrantService(
    testConfig(),
    client as unknown as import('@qdrant/js-client-rest').QdrantClient,
  );

  assert.deepEqual(await service.search({ groupId: 'org-1', vector: [0.1, 0.2, 0.3] }), []);
  assert.deepEqual(await service.hybridSearch({
    groupId: 'org-1',
    denseVector: [0.1, 0.2, 0.3],
    queryText: 'deployment guide',
  }), []);
});

test('deleting a document from a missing collection is idempotent', async () => {
  let deleteCalls = 0;
  const client = {
    getCollections: async () => ({ collections: [] }),
    delete: async () => {
      deleteCalls += 1;
      return { status: 'completed' };
    },
  };
  const service = new QdrantService(
    testConfig(),
    client as unknown as import('@qdrant/js-client-rest').QdrantClient,
  );

  assert.equal(await service.deleteDocument('org-1', 'doc-1'), 0);
  assert.equal(deleteCalls, 0);
});

test('deleting an absent document from an existing collection returns zero', async () => {
  let deleteCalls = 0;
  const client = {
    getCollections: async () => ({ collections: [{ name: 'knowledge_org-1' }] }),
    count: async () => ({ count: 0 }),
    delete: async () => {
      deleteCalls += 1;
      return { status: 'completed' };
    },
  };
  const service = new QdrantService(
    testConfig(),
    client as unknown as import('@qdrant/js-client-rest').QdrantClient,
  );

  assert.equal(await service.deleteDocument('org-1', 'doc-1'), 0);
  assert.equal(deleteCalls, 0);
});
