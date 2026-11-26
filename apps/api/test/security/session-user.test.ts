import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAccessMode, userFromSession } from '../../src/modules/auth/session-user.js';

test('userFromSession maps Better Auth session fields onto LogtoUser', () => {
  assert.deepEqual(
    userFromSession({ userId: 'user-1', email: 'a@example.com', orgId: 'org-a' }),
    {
      sub: 'user-1',
      email: 'a@example.com',
      orgId: 'org-a',
      accessMode: 'fixed',
    },
  );
});

test('resolveAccessMode stays fixed unless the org is a super org', () => {
  assert.equal(resolveAccessMode('org-a'), 'fixed');
  assert.equal(resolveAccessMode(null), 'fixed');
});
