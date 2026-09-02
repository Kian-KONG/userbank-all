import test from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT } from 'jose';
import { changeOwnPassword, PasswordChangeError } from '../../src/modules/auth/password.service.js';
import { isLogtoManagementConfigured } from '../../src/modules/auth/logto-management.js';
import { DEV_AUTH_ISSUER } from '../../src/modules/auth/dev-auth-adapter.js';
import { env } from '../../src/config/env.js';

test('changeOwnPassword rejects local dev-auth tokens', async () => {
  const token = await new SignJWT({ email: 'dev@localhost', organization_id: 'local-dev' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('dev-local-user')
    .setIssuer(DEV_AUTH_ISSUER)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(env.DEV_AUTH_SECRET));

  await assert.rejects(
    () => changeOwnPassword({
      userId: 'dev-local-user',
      accessToken: token,
      currentPassword: 'old-password-1',
      newPassword: 'new-password-1',
    }),
    (error: unknown) => error instanceof PasswordChangeError && error.statusCode === 501,
  );
});

test('changeOwnPassword rejects a too-short new password', async () => {
  await assert.rejects(
    () => changeOwnPassword({
      userId: 'user-1',
      accessToken: 'not-a-jwt',
      currentPassword: 'old-password-1',
      newPassword: 'short',
    }),
    (error: unknown) => error instanceof PasswordChangeError && error.statusCode === 400,
  );
});

test('changeOwnPassword returns 503 when Management API is not configured', async (t) => {
  if (isLogtoManagementConfigured()) {
    t.skip('LOGTO_M2M is configured in this environment');
    return;
  }
  await assert.rejects(
    () => changeOwnPassword({
      userId: 'user-1',
      accessToken: 'not-a-jwt',
      currentPassword: 'old-password-1',
      newPassword: 'new-password-1',
    }),
    (error: unknown) => error instanceof PasswordChangeError && error.statusCode === 503,
  );
});
