import test from 'node:test';
import assert from 'node:assert/strict';
import { mapDeepSeekResults } from '../../src/modules/agent/paid-search.client.js';

test('mapDeepSeekResults prefers the model summary over the short snippet', () => {
  const hits = mapDeepSeekResults({
    results: [
      {
        title: 'DeepSeek V4 released',
        url: 'https://example.com/v4',
        snippet: 'short blurb',
        summary: 'long model-oriented summary',
      },
      { title: '  ', url: 'https://example.com/x', snippet: 's'.repeat(500), summary: '' },
      { title: 'skip', url: '  ', summary: 'no url' },
      { title: 'Third', url: 'https://example.com/3', summary: 'more' },
    ],
  }, 2);

  assert.equal(hits.length, 2);
  assert.deepEqual(hits[0], {
    title: 'DeepSeek V4 released',
    url: 'https://example.com/v4',
    snippet: 'long model-oriented summary',
  });
  assert.equal(hits[1].title, 'https://example.com/x');
  assert.equal(hits[1].snippet.length, 400);
});

test('mapDeepSeekResults falls back to snippet when summary is missing', () => {
  const hits = mapDeepSeekResults({
    results: [{ title: 'T', url: 'https://example.com', snippet: 'blurb' }],
  }, 5);
  assert.equal(hits[0]?.snippet, 'blurb');
});

test('mapDeepSeekResults returns empty for missing or malformed results', () => {
  assert.deepEqual(mapDeepSeekResults({}, 5), []);
  assert.deepEqual(mapDeepSeekResults(null, 5), []);
  assert.deepEqual(mapDeepSeekResults({ results: 'nope' }, 5), []);
});
