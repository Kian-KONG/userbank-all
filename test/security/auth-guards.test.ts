import test from 'node:test';
import assert from 'node:assert/strict';
import { hasGroupAccess, hasSeedOrGroupAccess, requireOrgId } from '../../src/modules/auth/guards.js';

test('hasGroupAccess only allows exact non-empty group match', () => {
  assert.equal(hasGroupAccess('org-a', 'org-a'), true);
  assert.equal(hasGroupAccess('org-a', 'org-b'), false);
  assert.equal(hasGroupAccess(null, 'org-a'), false);
  assert.equal(hasGroupAccess(undefined, 'org-a'), false);
});

test('hasSeedOrGroupAccess requires matching group_id for seed and user resources', () => {
  assert.equal(hasSeedOrGroupAccess('seed', 'org-a', 'org-a'), true);
  assert.equal(hasSeedOrGroupAccess('seed', 'org-b', 'org-a'), false);
  assert.equal(hasSeedOrGroupAccess('user', 'org-a', 'org-a'), true);
  assert.equal(hasSeedOrGroupAccess('user', 'org-b', 'org-a'), false);
  assert.equal(hasSeedOrGroupAccess('user', null, 'org-a'), false);
});

test('requireOrgId returns org id when present', () => {
  let statusCalled = false;
  const reply = {
    status: (_code: number) => {
      statusCalled = true;
      return { send: (_body: unknown) => undefined };
    },
  } as any;

  const orgId = requireOrgId({ sub: 'u1', email: 'u1@example.com', orgId: 'org-a', accessMode: 'fixed' }, reply);
  assert.equal(orgId, 'org-a');
  assert.equal(statusCalled, false);
});

test('requireOrgId sends 403 when org id is missing', () => {
  let statusCode: number | null = null;
  let errorBody: unknown = null;
  const reply = {
    status: (code: number) => {
      statusCode = code;
      return {
        send: (body: unknown) => {
          errorBody = body;
        },
      };
    },
  } as any;

  const orgId = requireOrgId({ sub: 'u1', email: 'u1@example.com', orgId: null, accessMode: 'fixed' }, reply);
  assert.equal(orgId, null);
  assert.equal(statusCode, 403);
  assert.deepEqual(errorBody, { error: 'Organization context is required' });
});
