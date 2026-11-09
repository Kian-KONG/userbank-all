import test from 'node:test';
import assert from 'node:assert/strict';
import { mapSearxngResults } from '../../src/modules/agent/searxng.client.js';

test('mapSearxngResults keeps title url snippet and honors limit', () => {
  const hits = mapSearxngResults({
    results: [
      { title: 'Bosch', url: 'https://www.bosch.com', content: 'Home of Bosch' },
      { title: '', url: 'https://example.com/x', content: 'x'.repeat(500) },
      { title: 'skip', url: '  ', content: 'no url' },
      { title: 'Third', url: 'https://example.com/3', content: 'more' },
    ],
  }, 2);

  assert.equal(hits.length, 2);
  assert.deepEqual(hits[0], {
    title: 'Bosch',
    url: 'https://www.bosch.com',
    snippet: 'Home of Bosch',
  });
  assert.equal(hits[1].title, 'https://example.com/x');
  assert.equal(hits[1].snippet.length, 400);
});

test('mapSearxngResults returns empty for missing results', () => {
  assert.deepEqual(mapSearxngResults({}, 5), []);
  assert.deepEqual(mapSearxngResults(null, 5), []);
});
