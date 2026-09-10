import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAuthStage, type ResolveAuthStageInput } from '../src/features/auth/auth-stage.ts';

const idle: ResolveAuthStageInput = {
  isSigningOut: false,
  isLoading: false,
  hasError: false,
  isAuthenticated: false,
  storeAuthed: false,
  tokenError: false,
  isCallbackRoute: false,
  hasPersistedSession: false,
  hasInFlightSignIn: false,
  signInStarted: false,
};

test('cold start shows Sign in even while Logto reports isLoading', () => {
  assert.equal(resolveAuthStage({ ...idle, isLoading: true }), 'signed-out');
});

test('clicking Sign in shows redirecting before PKCE is written', () => {
  assert.equal(resolveAuthStage({ ...idle, isLoading: true, signInStarted: true }), 'redirecting');
});

test('stale PKCE on the landing page shows Sign in, not a stuck spinner', () => {
  assert.equal(resolveAuthStage({ ...idle, hasInFlightSignIn: true }), 'signed-out');
});

test('clicking Sign in still shows redirecting even with leftover PKCE', () => {
  assert.equal(
    resolveAuthStage({ ...idle, hasInFlightSignIn: true, signInStarted: true }),
    'redirecting',
  );
});

test('Logto callback stays on completing, never Sign in', () => {
  assert.equal(
    resolveAuthStage({ ...idle, isLoading: false, isCallbackRoute: true, hasInFlightSignIn: true }),
    'callback',
  );
  assert.equal(
    resolveAuthStage({ ...idle, isLoading: true, isCallbackRoute: true }),
    'callback',
  );
});

test('orphan callback without PKCE returns to Sign in after Logto idle', () => {
  assert.equal(
    resolveAuthStage({ ...idle, isCallbackRoute: true, isLoading: false }),
    'signed-out',
  );
});

test('persisted idToken restores without flashing Sign in', () => {
  assert.equal(
    resolveAuthStage({ ...idle, isLoading: true, hasPersistedSession: true }),
    'loading',
  );
});

test('authenticated without API token shows token stage, not loading', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      isLoading: true,
      isAuthenticated: true,
      hasPersistedSession: true,
    }),
    'token',
  );
});

test('ready only after Logto and API token are both present', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      isAuthenticated: true,
      storeAuthed: true,
      hasPersistedSession: true,
    }),
    'ready',
  );
});

test('sign-out and SDK errors take priority', () => {
  assert.equal(resolveAuthStage({ ...idle, isSigningOut: true, isLoading: true }), 'loading');
  assert.equal(resolveAuthStage({ ...idle, hasError: true, isCallbackRoute: true }), 'error');
});
