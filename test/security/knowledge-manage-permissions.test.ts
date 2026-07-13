import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canUserCancelDocument,
  canUserDeleteDocument,
  canUserRetryDocument,
  isLegacyOrphanDocument,
} from '../../src/modules/knowledge/document-access.js';

type DocFixture = {
  id: string;
  filename: string;
  sourceType: 'text' | 'image';
  status: 'pending' | 'processing' | 'completed' | 'partial' | 'failed' | 'cancelled';
  pageCount: number | null;
  expectedPageCount: number | null;
  size: number;
  groupId: string;
  userId: string | null;
  contentHash: string | null;
  errorMsg: string | null;
  deletedAt: string | null;
  deletedBy: string | null;
  createdAt: string;
};

function doc(partial: Partial<DocFixture> & Pick<DocFixture, 'id'>): DocFixture {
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
    deletedAt: null,
    deletedBy: null,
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

test('only knowledge writers can delete org-owned non-seed docs', () => {
  const owned = doc({ id: 'uuid-1', userId: null });
  assert.equal(canUserDeleteDocument(owned, 'member', {
    canManageOrgKnowledge: false,
  }), false);
  assert.equal(canUserDeleteDocument(owned, 'writer', {
    canManageOrgKnowledge: true,
  }), true);
});

test('regular members cannot delete legacy orphans without writer role', () => {
  const orphan = doc({ id: 'uuid-2', userId: null });
  assert.equal(canUserDeleteDocument(orphan, 'member', {
    canManageOrgKnowledge: false,
  }), false);
  assert.equal(canUserDeleteDocument(orphan, 'writer', {
    canManageOrgKnowledge: true,
  }), true);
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
  }), false);
  assert.equal(canUserRetryDocument(failed, 'writer', {
    canManageOrgKnowledge: true,
  }), true);

  const processing = doc({
    id: 'uuid-5',
    userId: null,
    status: 'processing',
    sourceType: 'image',
  });
  assert.equal(canUserCancelDocument(processing, 'member', {
    canManageOrgKnowledge: false,
  }), false);
  assert.equal(canUserCancelDocument(processing, 'writer', {
    canManageOrgKnowledge: true,
  }), true);
});
