import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUserRetryDocument,
  isDocumentIndexingActive,
  isImageRenderIncomplete,
  isVisionIndexIncomplete,
  resolveExpectedPageCount,
} from '../../src/modules/knowledge/document.service.js';

const owner = 'user-1';

test('resolveExpectedPageCount prefers expectedPageCount then pageCount then imageCount', () => {
  assert.equal(resolveExpectedPageCount({ expectedPageCount: 10, pageCount: 5 }, 3), 10);
  assert.equal(resolveExpectedPageCount({ expectedPageCount: null, pageCount: 5 }, 3), 5);
  assert.equal(resolveExpectedPageCount({ expectedPageCount: null, pageCount: null }, 3), 3);
});

test('isImageRenderIncomplete detects truncated page images', () => {
  const doc = { expectedPageCount: 10, pageCount: 3 };
  assert.equal(isImageRenderIncomplete(doc, 3, 10), true);
  assert.equal(isImageRenderIncomplete(doc, 10, 10), false);
  assert.equal(isImageRenderIncomplete(doc, 0, 0), false);
});

test('isVisionIndexIncomplete detects incomplete desc or chunk indexing', () => {
  assert.equal(isVisionIndexIncomplete(10, 10, 10), false);
  assert.equal(isVisionIndexIncomplete(5, 10, 10), true);
  assert.equal(isVisionIndexIncomplete(10, 5, 10), true);
  assert.equal(isVisionIndexIncomplete(0, 0, 0), false);
});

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
