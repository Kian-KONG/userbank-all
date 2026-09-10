import assert from 'node:assert/strict';
import test from 'node:test';
import {
  shouldAcquireApiToken,
  shouldRecoverStolenOidcCallback,
} from '../src/features/auth/oidc-callback-gate.ts';

test('does not acquire an API token while OIDC callback params are present', () => {
  assert.equal(
    shouldAcquireApiToken({
      isSigningOut: false,
      isLoading: false,
      isAuthenticated: true,
      storeAuthed: false,
      hasCallbackParams: true,
    }),
    false,
  );
});

test('acquires an API token after callback params are gone', () => {
  assert.equal(
    shouldAcquireApiToken({
      isSigningOut: false,
      isLoading: false,
      isAuthenticated: true,
      storeAuthed: false,
      hasCallbackParams: false,
    }),
    true,
  );
});

test('recovers when a leftover session would skip handleSignInCallback', () => {
  assert.equal(
    shouldRecoverStolenOidcCallback({
      hasCallbackParams: true,
      isAuthenticated: true,
      isLoading: false,
      callbackCompleted: false,
    }),
    true,
  );
});

test('does not reload after the current callback has finished', () => {
  assert.equal(
    shouldRecoverStolenOidcCallback({
      hasCallbackParams: true,
      isAuthenticated: true,
      isLoading: false,
      callbackCompleted: true,
    }),
    false,
  );
});
