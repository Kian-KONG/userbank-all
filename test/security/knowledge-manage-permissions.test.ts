import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUserCancelDocument,
  canUserDeleteDocument,
  canUserRetryDocument,
  isLegacyOrphanDocument,
  type DocumentRow,
} from '../../src/modules/knowledge/document.service.js';

function doc(partial: Partial<DocumentRow> & Pick<DocumentRow, 'id'>): DocumentRow {
  return {
    filename: 'doc.pdf',
    sourceType: 'image',
    status: 'completed',
    pageCount: 1,
    expectedPageCount: 1,
    size: 10,
    groupId: 'org-a',
    userId: null,
    contentHash: null,
    errorMsg: null,
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

test('seed knowledge documents cannot be deleted', () => {
  const seed = doc({ id: 'org-a::seed-knowledge::guide.md', userId: null });
  assert.equal(isLegacyOrphanDocument(seed), false);
  assert.equal(canUserDeleteDocument(seed, 'anyone'), false);
  assert.equal(canUserDeleteDocument(seed, 'anyone', { canManageOrgKnowledge: true }), false);
});

test('org knowledge writers can delete org-owned non-seed docs', () => {
  const owned = doc({ id: 'uuid-1', userId: null });
  assert.equal(canUserDeleteDocument(owned, 'member', {
    canManageOrgKnowledge: false,
    orgFileUploadEnabled: false,
  }), false);
  assert.equal(canUserDeleteDocument(owned, 'writer', {
    canManageOrgKnowledge: true,
    orgFileUploadEnabled: false,
  }), true);
});

test('open-upload orgs still allow any member to delete legacy orphans', () => {
  const orphan = doc({ id: 'uuid-2', userId: null });
  assert.equal(canUserDeleteDocument(orphan, 'member', {
    canManageOrgKnowledge: false,
    orgFileUploadEnabled: true,
  }), true);
});

test('uploaders can delete their own documents', () => {
  const personal = doc({ id: 'uuid-3', userId: 'user-1' });
  assert.equal(canUserDeleteDocument(personal, 'user-1'), true);
  assert.equal(canUserDeleteDocument(personal, 'user-2'), false);
});

test('writers can retry and cancel org-owned image docs', () => {
  const failed = doc({
    id: 'uuid-4',
    userId: null,
    status: 'failed',
    sourceType: 'image',
  });
  assert.equal(canUserRetryDocument(failed, 'member', {
    canManageOrgKnowledge: false,
    orgFileUploadEnabled: false,
  }), false);
  assert.equal(canUserRetryDocument(failed, 'writer', {
    canManageOrgKnowledge: true,
    orgFileUploadEnabled: false,
  }), true);

  const processing = doc({
    id: 'uuid-5',
    userId: null,
    status: 'processing',
    sourceType: 'image',
  });
  assert.equal(canUserCancelDocument(processing, 'member', {
    canManageOrgKnowledge: false,
    orgFileUploadEnabled: false,
  }), false);
  assert.equal(canUserCancelDocument(processing, 'writer', {
    canManageOrgKnowledge: true,
    orgFileUploadEnabled: false,
  }), true);
});
