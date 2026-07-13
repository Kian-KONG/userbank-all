import test from 'node:test';
import assert from 'node:assert/strict';
import { isDocumentDeleted } from '../../src/modules/knowledge/document-access.js';

test('isDocumentDeleted is false when deletedAt is null', () => {
  assert.equal(isDocumentDeleted({ deletedAt: null }), false);
  assert.equal(isDocumentDeleted({}), false);
});

test('isDocumentDeleted is true when deletedAt is set', () => {
  assert.equal(isDocumentDeleted({
    deletedAt: new Date().toISOString(),
  }), true);
});
