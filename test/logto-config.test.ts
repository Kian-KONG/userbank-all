import assert from 'node:assert/strict';
import test from 'node:test';
import {
  shouldRestartSignInAfterResumeFailure,
  stripReauthQuery,
} from '../src/features/auth/logto-reauth.ts';

test('stripReauthQuery drops reauth=1 and keeps other params', () => {
  assert.deepEqual(stripReauthQuery('?reauth=1'), { nextSearch: '', shouldReauth: true });
  assert.deepEqual(stripReauthQuery('?foo=1&reauth=1'), { nextSearch: 'foo=1', shouldReauth: true });
  assert.deepEqual(stripReauthQuery(''), { nextSearch: '', shouldReauth: false });
  assert.deepEqual(stripReauthQuery('?foo=1'), { nextSearch: 'foo=1', shouldReauth: false });
});

test('resume 400 restarts Sign in only when logged out', () => {
  assert.equal(
    shouldRestartSignInAfterResumeFailure({
      shouldReauth: true,
      isAuthenticated: false,
      isSigningOut: false,
    }),
    true,
  );
  assert.equal(
    shouldRestartSignInAfterResumeFailure({
      shouldReauth: true,
      isAuthenticated: true,
      isSigningOut: false,
    }),
    false,
  );
  assert.equal(
    shouldRestartSignInAfterResumeFailure({
      shouldReauth: true,
      isAuthenticated: false,
      isSigningOut: true,
    }),
    false,
  );
  assert.equal(
    shouldRestartSignInAfterResumeFailure({
      shouldReauth: false,
      isAuthenticated: false,
      isSigningOut: false,
    }),
    false,
  );
});

test('resume 400 does not restart Sign in while a persisted session is restoring', () => {
  assert.equal(
    shouldRestartSignInAfterResumeFailure({
      shouldReauth: true,
      isAuthenticated: false,
      isSigningOut: false,
      hasPersistedSession: true,
    }),
    false,
  );
  assert.equal(
    shouldRestartSignInAfterResumeFailure({
      shouldReauth: true,
      isAuthenticated: false,
      isSigningOut: false,
      isLogtoLoading: true,
    }),
    false,
  );
});
