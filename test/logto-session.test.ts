import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasInFlightLogtoSignIn,
  hasOidcCallbackParams,
  hasPersistedLogtoIdToken,
  isLogtoCallbackLocation,
  isLogtoCallbackPath,
  logtoItemKey,
} from '../src/features/auth/logto-session.ts';

function memoryStorage(initial: Record<string, string> = {}): Pick<Storage, 'getItem'> {
  const data = { ...initial };
  return {
    getItem(key: string) {
      return data[key] ?? null;
    },
  };
}

test('logtoItemKey matches @logto/browser storage layout', () => {
  assert.equal(logtoItemKey('app-1', 'idToken'), 'logto:app-1:idToken');
});

test('hasPersistedLogtoIdToken only looks at idToken', () => {
  const appId = 'app-1';
  assert.equal(hasPersistedLogtoIdToken(appId, memoryStorage()), false);
  assert.equal(
    hasPersistedLogtoIdToken(appId, memoryStorage({ [logtoItemKey(appId, 'idToken')]: 'jwt' })),
    true,
  );
});

test('hasInFlightLogtoSignIn reads current and legacy session keys', () => {
  const appId = 'app-1';
  assert.equal(hasInFlightLogtoSignIn(appId, memoryStorage()), false);
  assert.equal(
    hasInFlightLogtoSignIn(
      appId,
      memoryStorage({ [logtoItemKey(appId, 'signInSession')]: '{"state":"x"}' }),
    ),
    true,
  );
  assert.equal(
    hasInFlightLogtoSignIn(appId, memoryStorage({ [`logto:${appId}`]: '{"state":"x"}' })),
    true,
  );
});

test('isLogtoCallbackLocation treats /callback and code+state as returning from Logto', () => {
  assert.equal(isLogtoCallbackLocation('/callback', ''), true);
  assert.equal(isLogtoCallbackPath('/callback/'), true);
  assert.equal(isLogtoCallbackLocation('/callback/', ''), true);
  assert.equal(isLogtoCallbackLocation('/persona', '?code=abc&state=xyz'), true);
  assert.equal(isLogtoCallbackLocation('/persona', '?code=abc'), false);
  assert.equal(isLogtoCallbackLocation('/persona', ''), false);
});

test('hasOidcCallbackParams requires both code and state', () => {
  assert.equal(hasOidcCallbackParams('?code=abc&state=xyz'), true);
  assert.equal(hasOidcCallbackParams('code=abc&state=xyz'), true);
  assert.equal(hasOidcCallbackParams('?code=abc'), false);
  assert.equal(hasOidcCallbackParams(''), false);
});
