import assert from 'node:assert/strict';
import test from 'node:test';

import { parseEmbeddingResponse } from '../src/services/embedding.js';
import { prepareText } from '../src/services/text.js';

test('embedding response vectors are normalized and truncated to the configured dimension', () => {
  const vectors = parseEmbeddingResponse({
    data: [{ index: 0, embedding: [3, 4, 0] }],
  }, 1, 2);

  assert.deepEqual(vectors, [[0.6, 0.8]]);
});

test('query embeddings include the retrieval instruction while document embeddings do not', () => {
  const query = prepareText('Bosch access', 'query', 'Retrieve relevant passages');
  const document = prepareText('Bosch access', 'document', 'Retrieve relevant passages');

  assert.match(query, /^Instruct: Retrieve relevant passages\nQuery: Bosch access/);
  assert.equal(document, 'Bosch access<|endoftext|>');
});

test('embedding response parsing rejects missing vectors', () => {
  assert.throws(() => parseEmbeddingResponse({ data: [] }, 1, 3), /missing vector/);
});
