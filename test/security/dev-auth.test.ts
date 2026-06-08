import test from 'node:test';
import assert from 'node:assert/strict';
import { createDevAuthAdapter, isDevIssuedToken } from '../../src/modules/auth/dev-auth-adapter.js';

test('isDevIssuedToken detects dev issuer', async () => {
  const devAuth = createDevAuthAdapter();
  const token = await devAuth.issueToken({
    sub: 'dev-user-1',
    email: 'dev@localhost',
    orgId: 'local-dev',
  });

  assert.equal(isDevIssuedToken(token), true);
  assert.equal(isDevIssuedToken('opaque-token'), false);
});

test('dev auth adapter issues and verifies user claims', async () => {
  const devAuth = createDevAuthAdapter();
  const token = await devAuth.issueToken({
    sub: 'dev-user-2',
    email: 'alice@example.com',
    orgId: 'org-local',
  });

  const user = await devAuth.verifyToken(token);
  assert.deepEqual(user, {
    sub: 'dev-user-2',
    email: 'alice@example.com',
    orgId: 'org-local',
    accessMode: 'fixed',
  });
});
