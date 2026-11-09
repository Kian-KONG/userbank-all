import test from 'node:test';
import assert from 'node:assert/strict';
import { changeOwnPassword, PasswordChangeError } from '../../src/modules/auth/password.service.js';

test('changeOwnPassword rejects a too-short new password', async () => {
  await assert.rejects(
    () => changeOwnPassword({
      headers: {},
      currentPassword: 'old-password-1',
      newPassword: 'short',
    }),
    (error: unknown) => error instanceof PasswordChangeError && error.statusCode === 400,
  );
});

test('changeOwnPassword rejects matching current and new passwords', async () => {
  await assert.rejects(
    () => changeOwnPassword({
      headers: {},
      currentPassword: 'same-password-1',
      newPassword: 'same-password-1',
    }),
    (error: unknown) => error instanceof PasswordChangeError && error.statusCode === 400,
  );
});
