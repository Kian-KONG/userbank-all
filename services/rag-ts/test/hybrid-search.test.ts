import assert from 'node:assert/strict';
import test from 'node:test';

import { hybridSearch } from '../src/services/hybrid-search.js';
import type { QdrantClientPort, RerankerClient } from '../src/core/types.js';
import { makeDeps, searchHit, testConfig } from './helpers.js';

const config = testConfig({
  SEARCH_SCORE_THRESHOLD: '0.3',
  SEARCH_RERANK_SCORE_THRESHOLD: '0.3',
});

function searchDependencies(options: {
  dense: Partial<QdrantClientPort>;
  reranker?: Partial<RerankerClient>;
}) {
  return makeDeps({
    embedding: {
      embed: async () => [[0.1, 0.2, 0.3]],
    },
    qdrant: options.dense,
    ...(options.reranker ? { reranker: options.reranker } : {}),
  });
}

test('retrieval embeds the user query as an embedding query', async () => {
  let inputType: string | undefined;
  const deps = makeDeps({
    embedding: {
      embed: async (_texts, _model, type) => {
        inputType = type;
        return [[0.1, 0.2, 0.3]];
      },
    },
    qdrant: {
      search: async () => [searchHit()],
      hybridSearch: async () => [searchHit()],
    },
  });

  await hybridSearch({
    query: 'where is the policy?',
    groupId: 'org-1',
    config,
    qdrant: deps.qdrant,
    embedding: deps.embedding,
    reranker: deps.reranker,
    rerankEnabled: false,
  });

  assert.equal(inputType, 'query');
});

test('partial rerank responses leave unreturned dense hits at their dense score', async () => {
  const deps = searchDependencies({
    dense: {
      search: async () => [
        searchHit({ chunk_id: 'reranked', score: 0.95, dense_score: null }),
        searchHit({ chunk_id: 'dense-only', score: 0.81, dense_score: null }),
      ],
      hybridSearch: async () => [
        searchHit({ chunk_id: 'reranked', score: 0.95, dense_score: null }),
        searchHit({ chunk_id: 'dense-only', score: 0.81, dense_score: null }),
      ],
    },
    reranker: {
      rerank: async () => [{ index: 0, relevance_score: 0.92 }],
    },
  });

  const results = await hybridSearch({
    query: 'query', groupId: 'org-1', config,
    qdrant: deps.qdrant, embedding: deps.embedding, reranker: deps.reranker,
  });

  assert.deepEqual(results.map((row) => row.chunk_id), ['reranked', 'dense-only']);
  assert.equal(results[0]?.reranked, true);
  assert.equal(results[0]?.score, 0.92);
  assert.equal(results[1]?.reranked, false);
  assert.equal(results[1]?.score, 0.81);
  assert.equal(results[1]?.score_kind, 'cosine');
});

test('BM25-only candidates survive when the reranker scores them', async () => {
  const deps = searchDependencies({
    dense: {
      search: async () => [searchHit({ chunk_id: 'dense', score: 0.8, dense_score: null })],
      hybridSearch: async () => [
        searchHit({ chunk_id: 'dense', score: 0.8, dense_score: null, score_kind: 'rrf' }),
        searchHit({ chunk_id: 'bm25-only', text: 'exact phrase', score: 0.7, dense_score: null, score_kind: 'rrf' }),
      ],
    },
    reranker: {
      rerank: async (_query, documents) => documents.map((document, index) => ({
        index,
        relevance_score: index === 1 ? 0.88 : 0.2,
      })),
    },
  });

  const results = await hybridSearch({
    query: 'exact phrase', groupId: 'org-1', config,
    qdrant: deps.qdrant, embedding: deps.embedding, reranker: deps.reranker,
  });

  assert.deepEqual(results.map((row) => row.chunk_id), ['bm25-only']);
  assert.equal(results[0]?.reranked, true);
});

test('BM25-only candidates are dropped when reranking fails or is disabled', async () => {
  for (const rerankEnabled of [false, true]) {
    const deps = searchDependencies({
      dense: {
        search: async () => [searchHit({ chunk_id: 'dense', score: 0.8, dense_score: null })],
        hybridSearch: async () => [
          searchHit({ chunk_id: 'dense', score: 0.8, dense_score: null }),
          searchHit({ chunk_id: 'bm25-only', score: 0.7, dense_score: null }),
        ],
      },
      reranker: {
        rerank: async () => {
          throw new Error('rerank unavailable');
        },
      },
    });

    const results = await hybridSearch({
      query: 'query', groupId: 'org-1', config,
      qdrant: deps.qdrant, embedding: deps.embedding, reranker: deps.reranker,
      rerankEnabled,
    });

    assert.deepEqual(results.map((row) => row.chunk_id), ['dense']);
  }
});

test('hybrid search failure falls back to dense results', async () => {
  const deps = searchDependencies({
    dense: {
      search: async () => [searchHit({ chunk_id: 'dense', score: 0.9, dense_score: null })],
      hybridSearch: async () => {
        throw new Error('hybrid unavailable');
      },
    },
  });

  const results = await hybridSearch({
    query: 'query', groupId: 'org-1', config,
    qdrant: deps.qdrant, embedding: deps.embedding, reranker: deps.reranker,
    rerankEnabled: false,
  });

  assert.equal(results[0]?.chunk_id, 'dense');
  assert.equal(results[0]?.score_kind, 'cosine');
});

test('dense search failure remains fatal', async () => {
  const deps = searchDependencies({
    dense: {
      search: async () => {
        throw new Error('dense unavailable');
      },
      hybridSearch: async () => [],
    },
  });

  await assert.rejects(
    hybridSearch({
      query: 'query', groupId: 'org-1', config,
      qdrant: deps.qdrant, embedding: deps.embedding, reranker: deps.reranker,
    }),
    /dense unavailable/,
  );
});
