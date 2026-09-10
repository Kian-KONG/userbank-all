import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAuthStage, type ResolveAuthStageInput } from '../src/features/auth/auth-stage.ts';

const idle: ResolveAuthStageInput = {
  isSigningOut: false,
  hasError: false,
  isAuthenticated: false,
  storeAuthed: false,
  tokenError: false,
  isCallbackRoute: false,
  hasCallbackParams: false,
  hasPersistedSession: false,
  signInStarted: false,
  staleSessionMs: null,
};

test('cold start shows Sign in', () => {
  assert.equal(resolveAuthStage(idle), 'signed-out');
});

test('clicking Sign in shows redirecting before the browser leaves', () => {
  assert.equal(resolveAuthStage({ ...idle, signInStarted: true }), 'redirecting');
});

test('Logto callback with code stays on completing, never Sign in', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      isCallbackRoute: true,
      hasCallbackParams: true,
    }),
    'callback',
  );
});

test('empty /callback without OIDC params is Sign in', () => {
  assert.equal(resolveAuthStage({ ...idle, isCallbackRoute: true }), 'signed-out');
});

test('callback token error without a session shows Authentication failed', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      isCallbackRoute: true,
      hasCallbackParams: true,
      hasError: true,
    }),
    'error',
  );
});

test('SDK error is ignored when idToken already exists (refresh would succeed)', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      hasError: true,
      isAuthenticated: true,
      hasPersistedSession: true,
      storeAuthed: true,
      isCallbackRoute: true,
      hasCallbackParams: true,
    }),
    'callback',
  );
  assert.equal(
    resolveAuthStage({
      ...idle,
      hasError: true,
      isAuthenticated: true,
      hasPersistedSession: true,
      storeAuthed: true,
    }),
    'ready',
  );
});

test('persisted idToken restores without flashing Sign in or Authentication failed', () => {
  assert.equal(resolveAuthStage({ ...idle, hasPersistedSession: true }), 'loading');
  assert.equal(
    resolveAuthStage({ ...idle, hasPersistedSession: true, hasError: true }),
    'loading',
  );
});

test('stale persisted session with error past the timeout shows error, not loading', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      hasPersistedSession: true,
      hasError: true,
      staleSessionMs: 15000,
    }),
    'error',
  );
  assert.equal(
    resolveAuthStage({
      ...idle,
      storeAuthed: true,
      hasError: true,
      staleSessionMs: 20000,
    }),
    'error',
  );
});

test('stale persisted session before the timeout stays loading', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      hasPersistedSession: true,
      hasError: true,
      staleSessionMs: 0,
    }),
    'loading',
  );
  assert.equal(
    resolveAuthStage({
      ...idle,
      hasPersistedSession: true,
      hasError: true,
      staleSessionMs: 14999,
    }),
    'loading',
  );
});

test('stale persisted session without an SDK error stays loading', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      hasPersistedSession: true,
      staleSessionMs: 30000,
    }),
    'loading',
  );
});

test('authenticated Logto session enters the app without waiting for API token', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      isAuthenticated: true,
      hasPersistedSession: true,
      hasError: true,
    }),
    'ready',
  );
});

test('ready after Logto login even before API token / org hydrate', () => {
  assert.equal(
    resolveAuthStage({
      ...idle,
      isAuthenticated: true,
      storeAuthed: false,
      hasPersistedSession: true,
    }),
    'ready',
  );
});

test('sign-out takes priority; SDK errors only matter without a session', () => {
  assert.equal(resolveAuthStage({ ...idle, isSigningOut: true }), 'loading');
  assert.equal(resolveAuthStage({ ...idle, hasError: true }), 'error');
});
