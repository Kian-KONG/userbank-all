import assert from 'node:assert/strict';
import test from 'node:test';
import { sleepWithAbort, withRetry } from '../src/lib/retry.ts';
import { createError } from '../src/lib/errors.ts';

const noBackoff = { backoffMs: () => 0 };

test('withRetry retries retriable failures before any output', async () => {
  let calls = 0;
  const result = await withRetry(async () => {
    calls += 1;
    if (calls < 3) throw new TypeError('fetch failed');
    return 'ok';
  }, new AbortController().signal, noBackoff);
  assert.equal(result, 'ok');
  assert.equal(calls, 3);
});

test('withRetry does not retry once a stream event was received', async () => {
  let calls = 0;
  let receivedEvent = false;
  await assert.rejects(
    withRetry(async () => {
      calls += 1;
      receivedEvent = true; // simulates an SSE chunk arriving
      throw new TypeError('terminated'); // mid-stream disconnect
    }, new AbortController().signal, {
      ...noBackoff,
      canRetry: () => !receivedEvent,
    }),
    (error: unknown) => (error as { code?: string }).code === 'network',
  );
  assert.equal(calls, 1);
});

test('withRetry does not retry non-retriable server errors', async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(async () => {
      calls += 1;
      throw createError('LLM failed', { code: 'server', retriable: false });
    }, new AbortController().signal, noBackoff),
    /LLM failed/,
  );
  assert.equal(calls, 1);
});

test('withRetry runs onRetry before each retry', async () => {
  let calls = 0;
  let resets = 0;
  await withRetry(async () => {
    calls += 1;
    if (calls < 2) throw new TypeError('fetch failed');
    return 'ok';
  }, new AbortController().signal, {
    ...noBackoff,
    onRetry: () => { resets += 1; },
  });
  assert.equal(resets, 1);
});

test('withRetry stops after maxRetries', async () => {
  let calls = 0;
  await assert.rejects(
    withRetry(async () => {
      calls += 1;
      throw new TypeError('fetch failed');
    }, new AbortController().signal, { ...noBackoff, maxRetries: 1 }),
  );
  assert.equal(calls, 2);
});

test('abort interrupts the backoff sleep between retries', async () => {
  const ac = new AbortController();
  let calls = 0;
  const started = Date.now();
  await assert.rejects(
    withRetry(async () => {
      calls += 1;
      setTimeout(() => ac.abort(), 10);
      throw new TypeError('fetch failed');
    }, ac.signal, { backoffMs: () => 60_000 }),
    (error: unknown) => (error as Error).name === 'AbortError',
  );
  assert.equal(calls, 1);
  assert.ok(Date.now() - started < 5_000, 'must not wait for the full backoff');
});

test('sleepWithAbort rejects immediately for an already aborted signal', async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    sleepWithAbort(60_000, ac.signal),
    (error: unknown) => (error as Error).name === 'AbortError',
  );
});

test('withRetry throws AbortError without calling fn when already aborted', async () => {
  const ac = new AbortController();
  ac.abort();
  let calls = 0;
  await assert.rejects(
    withRetry(async () => { calls += 1; return 'ok'; }, ac.signal, noBackoff),
    (error: unknown) => (error as Error).name === 'AbortError',
  );
  assert.equal(calls, 0);
});