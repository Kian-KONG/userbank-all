import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLogtoErrorBody } from '../../src/modules/auth/password-policy-message.js';

test('formatLogtoErrorBody interpolates Logto {{details}} from data.message', () => {
  assert.equal(
    formatLogtoErrorBody({
      code: 'request.invalid_input',
      data: { message: 'User information data is required to check user information.' },
      message: 'Input is invalid. {{details}}',
    }),
    'User information data is required to check user information.',
  );
});

test('formatLogtoErrorBody lists Logto password rejection issues', () => {
  const message = formatLogtoErrorBody({
    result: false,
    issues: [
      { code: 'password_rejected.too_short', interpolation: { min: 8 } },
      { code: 'password_rejected.pwned' },
      { code: 'password_rejected.restricted.sequence' },
    ],
  });
  assert.match(message ?? '', /at least 8 characters/i);
  assert.match(message ?? '', /data breach/i);
  assert.match(message ?? '', /sequential characters/i);
});

test('formatLogtoErrorBody describes repeated characters', () => {
  assert.equal(
    formatLogtoErrorBody({
      issues: [{ code: 'password_rejected.restricted.repetition' }],
    }),
    'Avoid repeating the same character (for example aaaa or 1111).',
  );
});
