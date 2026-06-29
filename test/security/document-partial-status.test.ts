import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUserRetryDocument,
  isDocumentIndexingActive,
} from '../../src/modules/knowledge/document.service.js';

const owner = 'user-1';

test('isDocumentIndexingActive treats partial as not active', () => {
  assert.equal(isDocumentIndexingActive('partial'), false);
  assert.equal(isDocumentIndexingActive('pending'), true);
  assert.equal(isDocumentIndexingActive('processing'), true);
  assert.equal(isDocumentIndexingActive('completed'), false);
  assert.equal(isDocumentIndexingActive('failed'), false);
});

test('canUserRetryDocument allows failed and partial image documents for owner', () => {
  const base = { id: 'doc-1', userId: owner, sourceType: 'image' as const };
  assert.equal(canUserRetryDocument({ ...base, status: 'failed' }, owner), true);
  assert.equal(canUserRetryDocument({ ...base, status: 'partial' }, owner), true);
});

test('canUserRetryDocument rejects non-image and non-retryable statuses', () => {
  const base = { id: 'doc-1', userId: owner, sourceType: 'image' as const };
  assert.equal(canUserRetryDocument({ ...base, status: 'completed' }, owner), false);
  assert.equal(canUserRetryDocument({ ...base, status: 'processing' }, owner), false);
  assert.equal(
    canUserRetryDocument({ id: 'doc-1', userId: owner, sourceType: 'text', status: 'failed' }, owner),
    false,
  );
});

test('canUserRetryDocument rejects other users unless legacy orphan', () => {
  const base = { id: 'doc-1', userId: 'other-user', sourceType: 'image' as const, status: 'partial' as const };
  assert.equal(canUserRetryDocument(base, owner), false);
  assert.equal(canUserRetryDocument({ ...base, userId: null }, owner), true);
});
