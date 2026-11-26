import assert from 'node:assert/strict';
import test from 'node:test';

import { RerankerError, parseRerankScores } from '../src/services/reranker.js';

test('rerank response parsing accepts top-level and output-wrapped results', () => {
  assert.deepEqual(
    parseRerankScores({ results: [{ index: 0, relevance_score: 0.8 }] }, 2),
    [{ index: 0, relevance_score: 0.8 }],
  );
  assert.deepEqual(
    parseRerankScores({ output: { results: [{ index: 1, score: 0.7 }] } }, 2),
    [{ index: 1, relevance_score: 0.7 }],
  );
});

test('rerank response parsing ignores invalid and duplicate indices', () => {
  const scores = parseRerankScores({
    results: [
      { index: 0, relevance_score: 0.2 },
      { index: 0, relevance_score: 0.9 },
      { index: -1, relevance_score: 0.8 },
      { index: 2, relevance_score: 0.7 },
      { index: 1, relevance_score: 'bad' },
      { index: '1', relevance_score: 0.4 },
    ],
  }, 2);

  assert.deepEqual(scores, [{ index: 0, relevance_score: 0.9 }]);
});

test('rerank response parsing rejects malformed result collections', () => {
  assert.throws(
    () => parseRerankScores({ results: null }, 2),
    (error: unknown) => error instanceof RerankerError && error.statusCode === 502,
  );
});
