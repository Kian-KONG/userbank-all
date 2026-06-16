import test from 'node:test';
import assert from 'node:assert/strict';
import { startOrgExpiryScanner } from '../../src/modules/orgs/org-expiry.scanner.js';

interface LogCapture {
  info: string[];
  warn: string[];
  error: string[];
}

function makeLogger(): LogCapture & { logger: ExpiryScannerOptions['logger'] } {
  const cap: LogCapture = { info: [], warn: [], error: [] };
  return {
    ...cap,
    logger: {
      info: (m) => cap.info.push(m),
      warn: (m) => cap.warn.push(m),
      error: (m) => cap.error.push(m),
    },
  };
}

type ExpiryScannerOptions = NonNullable<Parameters<typeof startOrgExpiryScanner>[0]>;

test('scanner runs the scan function on init and logs the result', async () => {
  const cap = makeLogger();
  const calls: Date[] = [];
  const fixed = new Date('2026-06-16T03:00:00Z');
  const handle = startOrgExpiryScanner({
    intervalMs: 60_000,
    logger: cap.logger,
    now: () => fixed,
    scan: async (now) => {
      calls.push(now);
      return 0;
    },
  });
  // Allow the async startup tick to complete
  await new Promise((r) => setTimeout(r, 20));
  handle.stop();
  assert.deepEqual(calls, [fixed]);
  assert.ok(cap.info.some((m) => m.includes('scanner started')));
  assert.ok(cap.info.some((m) => m.includes('no expired trials')));
});

test('scanner logs the number of marked orgs when scan returns > 0', async () => {
  const cap = makeLogger();
  const handle = startOrgExpiryScanner({
    intervalMs: 60_000,
    logger: cap.logger,
    scan: async () => 3,
  });
  await new Promise((r) => setTimeout(r, 20));
  handle.stop();
  assert.ok(cap.info.some((m) => m.includes('marked 3 trial org(s) as expired')));
});

test('scanner logs an error and continues when scan throws', async () => {
  const cap = makeLogger();
  const handle = startOrgExpiryScanner({
    intervalMs: 60_000,
    logger: cap.logger,
    scan: async () => {
      throw new Error('db down');
    },
  });
  await new Promise((r) => setTimeout(r, 20));
  handle.stop();
  assert.ok(cap.error.some((m) => m.includes('scan failed') && m.includes('db down')));
});

test('scanner is a no-op when intervalMs is 0 or negative', () => {
  const cap = makeLogger();
  const handle = startOrgExpiryScanner({
    intervalMs: 0,
    logger: cap.logger,
  });
  handle.stop();
  assert.ok(cap.info.some((m) => m.includes('disabled')));
});

test('scanner stop() prevents further ticks', async () => {
  const cap = makeLogger();
  let calls = 0;
  const handle = startOrgExpiryScanner({
    intervalMs: 60_000,
    logger: cap.logger,
    scan: async () => { calls += 1; return 0; },
  });
  await new Promise((r) => setTimeout(r, 20));
  handle.stop();
  const callsAfterStop = calls;
  // Give the (now-stopped) scanner extra time — no new calls should happen.
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(calls, callsAfterStop);
});
