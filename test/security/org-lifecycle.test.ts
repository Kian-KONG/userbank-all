import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEffectiveStatus } from '../../src/modules/auth/org-lifecycle.js';

test('computeEffectiveStatus keeps active as active', () => {
  const result = computeEffectiveStatus({
    dbStatus: 'active',
    trialEndsAt: null,
    now: new Date('2026-06-16T00:00:00Z'),
  });
  assert.equal(result, 'active');
});

test('computeEffectiveStatus keeps trial with null end date as trial', () => {
  const result = computeEffectiveStatus({
    dbStatus: 'trial',
    trialEndsAt: null,
    now: new Date('2026-06-16T00:00:00Z'),
  });
  assert.equal(result, 'trial');
});

test('computeEffectiveStatus keeps trial with future end date as trial', () => {
  const result = computeEffectiveStatus({
    dbStatus: 'trial',
    trialEndsAt: new Date('2026-12-31T23:59:59Z'),
    now: new Date('2026-06-16T00:00:00Z'),
  });
  assert.equal(result, 'trial');
});

test('computeEffectiveStatus marks trial with past end date as expired', () => {
  const result = computeEffectiveStatus({
    dbStatus: 'trial',
    trialEndsAt: new Date('2026-06-15T23:59:59Z'),
    now: new Date('2026-06-16T00:00:00Z'),
  });
  assert.equal(result, 'expired');
});

test('computeEffectiveStatus marks trial with exact-now end date as expired', () => {
  // If endsAt <= now, it has expired
  const now = new Date('2026-06-16T00:00:00Z');
  const result = computeEffectiveStatus({
    dbStatus: 'trial',
    trialEndsAt: now,
    now,
  });
  assert.equal(result, 'expired');
});

test('computeEffectiveStatus keeps suspended as suspended', () => {
  const result = computeEffectiveStatus({
    dbStatus: 'suspended',
    trialEndsAt: null,
    now: new Date('2026-06-16T00:00:00Z'),
  });
  assert.equal(result, 'suspended');
});

test('computeEffectiveStatus ignores trialEndsAt for non-trial statuses', () => {
  // Even with a past date, active remains active
  const result = computeEffectiveStatus({
    dbStatus: 'active',
    trialEndsAt: new Date('2020-01-01T00:00:00Z'),
    now: new Date('2026-06-16T00:00:00Z'),
  });
  assert.equal(result, 'active');
});

test('computeEffectiveStatus handles string trialEndsAt (ISO)', () => {
  const result = computeEffectiveStatus({
    dbStatus: 'trial',
    trialEndsAt: '2026-06-15T23:59:59Z' as unknown as Date,
    now: new Date('2026-06-16T00:00:00Z'),
  });
  assert.equal(result, 'expired');
});
