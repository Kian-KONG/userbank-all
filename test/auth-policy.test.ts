import assert from 'node:assert/strict';
import test from 'node:test';
import { decideUnauthorized, isIdempotentMethod } from '../src/features/auth/model/select-unauthorized.ts';
import { decideReauth } from '../src/features/auth/model/select-reauth.ts';
import { initialAuthState } from '../src/features/auth/model/types.ts';

test('401 without a bearer token does not logout', () => {
  assert.equal(
    decideUnauthorized(initialAuthState, { hadBearerToken: false, refreshFailed: false }),
    'pass-through',
  );
});

test('401 with a bearer token refreshes once', () => {
  assert.equal(
    decideUnauthorized(
      { ...initialAuthState, apiToken: 'aaa.bbb.ccc', sessionPhase: 'active' },
      { hadBearerToken: true, refreshFailed: false },
    ),
    'refresh-and-retry',
  );
});

test('401 after refresh failure logs out', () => {
  assert.equal(
    decideUnauthorized(initialAuthState, { hadBearerToken: true, refreshFailed: true }),
    'logout',
  );
});

test('only idempotent methods may be replayed after a 401 refresh', () => {
  for (const method of ['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS', 'get', undefined, null]) {
    assert.equal(isIdempotentMethod(method), true, String(method));
  }
  for (const method of ['POST', 'PATCH', 'post']) {
    assert.equal(isIdempotentMethod(method), false, method);
  }
});

test('reauth restarts Sign in only when logged out', () => {
  assert.equal(decideReauth(initialAuthState, true), 'restart-sign-in');
  assert.equal(
    decideReauth({ ...initialAuthState, logtoPhase: 'authenticated' }, true),
    'ignore',
  );
  assert.equal(
    decideReauth({ ...initialAuthState, sessionPhase: 'signing-out' }, true),
    'ignore',
  );
  assert.equal(decideReauth(initialAuthState, false), 'ignore');
});
