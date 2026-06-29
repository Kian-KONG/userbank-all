import test from 'node:test';
import assert from 'node:assert/strict';
import { hashFileContent } from '../../src/modules/knowledge/content-hash.js';

test('hashFileContent returns stable SHA-256 hex', () => {
  const buffer = Buffer.from('hello knowledge');
  assert.equal(
    hashFileContent(buffer),
    'd3a539b57b3fd80ae49c098386559e97238da89cd3b837c2c5a41218307332f6',
  );
});
