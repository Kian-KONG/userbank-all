import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPasswordResetEmail,
  toPublicPasswordResetUrl,
} from '../../src/modules/auth/password-reset-content.js';

test('buildPasswordResetEmail includes the reset URL and expiry copy', () => {
  const url = 'https://www.userbank.tech/reset-password?token=abc';
  const email = buildPasswordResetEmail(url);

  assert.equal(email.subject, 'Reset your User Bank password');
  assert.match(email.text, /expires in 1 hour/);
  assert.equal(email.text.includes(url), true);
  assert.equal(email.html.includes(url), true);
  assert.match(email.text, /如非本人操作/);
});

test('toPublicPasswordResetUrl prefixes Better Auth /auth paths with /api', () => {
  assert.equal(
    toPublicPasswordResetUrl(
      'https://www.userbank.tech/auth/reset-password/tok?callbackURL=https://www.userbank.tech/reset-password',
    ),
    'https://www.userbank.tech/api/auth/reset-password/tok?callbackURL=https://www.userbank.tech/reset-password',
  );
  assert.equal(
    toPublicPasswordResetUrl('https://www.userbank.tech/reset-password?token=abc'),
    'https://www.userbank.tech/reset-password?token=abc',
  );
});
