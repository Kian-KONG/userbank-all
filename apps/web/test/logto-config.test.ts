import assert from 'node:assert/strict';
import test from 'node:test';
import { stripReauthQuery } from '../src/features/auth/logto-reauth.ts';

test('stripReauthQuery drops reauth=1 and keeps other params', () => {
  assert.deepEqual(stripReauthQuery('?reauth=1'), { nextSearch: '', shouldReauth: true });
  assert.deepEqual(stripReauthQuery('?foo=1&reauth=1'), { nextSearch: 'foo=1', shouldReauth: true });
  assert.deepEqual(stripReauthQuery(''), { nextSearch: '', shouldReauth: false });
  assert.deepEqual(stripReauthQuery('?foo=1'), { nextSearch: 'foo=1', shouldReauth: false });
});
