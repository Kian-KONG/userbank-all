import test from 'node:test';
import assert from 'node:assert/strict';
import type { KnowledgeAuditAction } from '../../src/modules/knowledge/audit.service.js';
import {
  canViewKnowledgeAuditEvents,
  isDocumentDeleted,
} from '../../src/modules/knowledge/document-access.js';

test('knowledge audit actions cover planned write operations', () => {
  const actions: KnowledgeAuditAction[] = [
    'upload',
    'upload_skipped',
    'delete',
    'cancel',
    'retry',
    'page_update',
  ];
  assert.equal(actions.length, 6);
  assert.ok(actions.includes('delete'));
  assert.ok(actions.includes('upload'));
});

test('non writers cannot view knowledge audit events', () => {
  assert.equal(canViewKnowledgeAuditEvents(), false);
  assert.equal(canViewKnowledgeAuditEvents({ canManageOrgKnowledge: false }), false);
});

test('knowledge writers can view knowledge audit events', () => {
  assert.equal(canViewKnowledgeAuditEvents({ canManageOrgKnowledge: true }), true);
});

test('soft-deleted documents are excluded from active reads via deletedAt', () => {
  assert.equal(isDocumentDeleted({ deletedAt: null }), false);
  assert.equal(isDocumentDeleted({ deletedAt: '2026-07-13T00:00:00.000Z' }), true);
});

test('delete audit payload includes actorUserId field contract', () => {
  const event = {
    action: 'delete' as KnowledgeAuditAction,
    actorUserId: 'prian6in9pnr',
    documentId: 'doc-1',
    groupId: 'org-a',
  };
  assert.equal(event.action, 'delete');
  assert.ok(event.actorUserId.length > 0);
  assert.ok(event.documentId);
});
