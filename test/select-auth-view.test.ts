import assert from 'node:assert/strict';
import test from 'node:test';
import { selectAuthViewFromState } from '../src/features/auth/model/select-auth-view.ts';
import { initialAuthState, type AuthState } from '../src/features/auth/model/types.ts';

function view(overrides: Partial<AuthState>) {
  return selectAuthViewFromState({ ...initialAuthState, ...overrides });
}

const readySession: Partial<AuthState> = {
  logtoPhase: 'authenticated',
  sessionPhase: 'active',
  apiToken: 'legacy-store-token',
  apiTokenPhase: 'ready',
  organizationId: 'legacy-org',
  hasPersistedSession: true,
};

test('cold start shows Sign in', () => {
  assert.equal(view({}), 'signed-out');
});

test('clicking Sign in shows redirecting before the browser leaves', () => {
  assert.equal(view({ signInPhase: 'redirecting' }), 'redirecting');
});

test('Logto callback with code stays on completing, never Sign in', () => {
  assert.equal(view({ routeKind: 'callback', hasCallbackParams: true }), 'callback');
});

test('empty /callback without OIDC params is Sign in', () => {
  assert.equal(view({ routeKind: 'callback' }), 'signed-out');
});

test('callback token error without a session shows Authentication failed', () => {
  assert.equal(
    view({ routeKind: 'callback', hasCallbackParams: true, logtoError: 'sdk' }),
    'error',
  );
});

test('SDK error is ignored when idToken already exists (refresh would succeed)', () => {
  assert.equal(
    view({
      ...readySession,
      logtoError: 'sdk',
      routeKind: 'callback',
      hasCallbackParams: true,
    }),
    'callback',
  );
  assert.equal(view({ ...readySession, logtoError: 'sdk' }), 'ready');
});

test('persisted idToken restores without flashing Sign in or Authentication failed', () => {
  assert.equal(view({ hasPersistedSession: true }), 'loading');
  assert.equal(view({ hasPersistedSession: true, logtoError: 'sdk' }), 'loading');
});

test('stale persisted session with error past the timeout shows error, not loading', () => {
  assert.equal(
    view({
      hasPersistedSession: true,
      logtoError: 'sdk',
      staleStartedAt: 0,
      nowMs: 15_000,
    }),
    'error',
  );
  assert.equal(
    view({
      sessionPhase: 'active',
      apiToken: 'legacy-store-token',
      apiTokenPhase: 'ready',
      organizationId: 'legacy-org',
      logtoError: 'sdk',
      staleStartedAt: 0,
      nowMs: 20_000,
    }),
    'error',
  );
});

test('stale persisted session before the timeout stays loading', () => {
  assert.equal(
    view({
      hasPersistedSession: true,
      logtoError: 'sdk',
      staleStartedAt: 0,
      nowMs: 0,
    }),
    'loading',
  );
  assert.equal(
    view({
      hasPersistedSession: true,
      logtoError: 'sdk',
      staleStartedAt: 0,
      nowMs: 14_999,
    }),
    'loading',
  );
});

test('stale persisted session without an SDK error stays loading', () => {
  assert.equal(
    view({
      hasPersistedSession: true,
      staleStartedAt: 0,
      nowMs: 30_000,
    }),
    'loading',
  );
});

test('authenticated without API token shows token stage, not error', () => {
  assert.equal(
    view({
      logtoPhase: 'authenticated',
      hasPersistedSession: true,
      logtoError: 'sdk',
    }),
    'token',
  );
});

test('ready only after Logto and API token are both present', () => {
  assert.equal(view(readySession), 'ready');
});

test('sign-out takes priority; SDK errors only matter without a session', () => {
  assert.equal(view({ sessionPhase: 'signing-out' }), 'loading');
  assert.equal(view({ logtoError: 'sdk' }), 'error');
});
