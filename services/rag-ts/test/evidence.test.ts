import assert from 'node:assert/strict';
import test from 'node:test';

import { classifyEvidence } from '../src/services/evidence.js';
import { searchHit } from './helpers.js';

test('evidence classification distinguishes abstain, weak, and grounded results', () => {
  assert.equal(classifyEvidence([]), 'abstain');
  assert.equal(classifyEvidence([
    searchHit({ reranked: true, score: 0.9, dense_score: null }),
  ]), 'low_evidence');

  const grounded = classifyEvidence([
    searchHit({ reranked: true, score: 0.9, dense_score: null }),
    searchHit({ reranked: true, score: 0.4, dense_score: null }),
  ]);
  assert.equal(grounded, 'grounded');
});

test('evidence classification uses dense scores for unreranked hybrid hits', () => {
  const results = [
    searchHit({ reranked: false, score: 0.9, dense_score: 0.7 }),
    searchHit({ reranked: false, score: 0.8, dense_score: 0.6 }),
  ];
  assert.equal(classifyEvidence(results), 'grounded');
});
