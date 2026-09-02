import assert from 'node:assert/strict';
import test from 'node:test';
import { runSignOutFn } from '../src/stores/run-sign-out-fn.ts';

test('runSignOutFn invokes a direct sign-out callback', () => {
  let called = 0;
  runSignOutFn(() => {
    called += 1;
  });
  assert.equal(called, 1);
});

test('runSignOutFn unwraps the nested callback used by React-style setters', () => {
  let called = 0;
  runSignOutFn(() => () => {
    called += 1;
  });
  assert.equal(called, 1);
});
