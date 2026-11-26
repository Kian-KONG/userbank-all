import test from 'node:test';
import assert from 'node:assert/strict';
import { countDescPathsInRange } from '../../src/modules/knowledge/indexer/oss-storage.js';

test('countDescPathsInRange aggregates desc files per document within pageCount', () => {
  const paths = [
    'doc-a/chunks/page_001.desc.txt',
    'doc-a/chunks/page_002.desc.txt',
    'doc-a/chunks/page_010.desc.txt',
    'doc-b/chunks/page_001.desc.txt',
    'other/chunks/page_001.desc.txt',
    'doc-a/chunks/page_001.txt',
  ];
  const counts = countDescPathsInRange(paths, [
    { id: 'doc-a', pageCount: 5 },
    { id: 'doc-b', pageCount: 1 },
  ]);

  assert.equal(counts.get('doc-a'), 2);
  assert.equal(counts.get('doc-b'), 1);
  assert.equal(counts.has('other'), false);
});
