import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAuthBaseUrl } from '../src/features/auth/auth-base-url.ts';

test('resolveAuthBaseUrl keeps an absolute API origin', () => {
  assert.equal(
    resolveAuthBaseUrl('https://www.userbank.tech/api'),
    'https://www.userbank.tech/api/auth',
  );
});

test('resolveAuthBaseUrl prefixes window.origin for relative /api', () => {
  const previous = globalThis.window;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://www.userbank.tech' } },
  });
  try {
    assert.equal(resolveAuthBaseUrl('/api'), 'https://www.userbank.tech/api/auth');
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, 'window');
    } else {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: previous });
    }
  }
});
