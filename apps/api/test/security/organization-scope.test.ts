import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessGroup,
  canAccessSeedOrGroup,
  resolveOrganizationScope,
  shouldFilterByGroupId,
} from '../../src/modules/auth/organization-scope.js';

test('fixed scope only allows matching group_id', () => {
  const scope = { orgId: 'org-a', accessMode: 'fixed' as const };
  assert.equal(canAccessGroup(scope, 'org-a'), true);
  assert.equal(canAccessGroup(scope, 'org-b'), false);
  assert.equal(shouldFilterByGroupId(scope), true);
});

test('all scope can access any group_id and skips list filters', () => {
  const scope = { orgId: 'platform', accessMode: 'all' as const };
  assert.equal(canAccessGroup(scope, 'org-a'), true);
  assert.equal(canAccessGroup(scope, null), true);
  assert.equal(shouldFilterByGroupId(scope), false);
});

test('canAccessSeedOrGroup isolates seed data by group_id like user data', () => {
  const fixed = { orgId: 'org-a', accessMode: 'fixed' as const };
  const all = { orgId: 'platform', accessMode: 'all' as const };
  assert.equal(canAccessSeedOrGroup(fixed, 'seed', 'org-a'), true);
  assert.equal(canAccessSeedOrGroup(fixed, 'seed', 'org-b'), false);
  assert.equal(canAccessSeedOrGroup(all, 'seed', 'org-b'), true);
  assert.equal(canAccessSeedOrGroup(fixed, 'user', 'org-b'), false);
  assert.equal(canAccessSeedOrGroup(all, 'user', 'org-b'), true);
});

test('resolveOrganizationScope returns null without org id', () => {
  assert.equal(
    resolveOrganizationScope({ sub: 'u1', email: 'u1@example.com', orgId: null, accessMode: 'fixed' }),
    null,
  );
});
