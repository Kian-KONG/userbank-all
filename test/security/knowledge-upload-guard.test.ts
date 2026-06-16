import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateKnowledgeUpload } from '../../src/modules/auth/guards.js';
import type { OrgContext } from '../../src/modules/auth/org-features.js';

function makeCtx(overrides: Partial<OrgContext> = {}): OrgContext {
  return {
    orgId: 'org-test',
    status: 'active',
    dbStatus: 'active',
    trialEndsAt: null,
    features: { knowledgeLibrary: true, knowledgeUpload: true },
    ...overrides,
  };
}

test('evaluateKnowledgeUpload allows active org with all features on', () => {
  const decision = evaluateKnowledgeUpload(makeCtx());
  assert.deepEqual(decision, { allowed: true });
});

test('evaluateKnowledgeUpload allows trial org with upload feature on', () => {
  const decision = evaluateKnowledgeUpload(
    makeCtx({ status: 'trial', dbStatus: 'trial' }),
  );
  assert.deepEqual(decision, { allowed: true });
});

test('evaluateKnowledgeUpload denies expired org even with feature on', () => {
  const decision = evaluateKnowledgeUpload(
    makeCtx({ status: 'expired', dbStatus: 'expired' }),
  );
  assert.deepEqual(decision, { allowed: false, reason: 'trial_expired' });
});

test('evaluateKnowledgeUpload denies expired org even when manifest did not disable upload', () => {
  // Effective status wins over manifest override — expired is always read-only.
  const decision = evaluateKnowledgeUpload(
    makeCtx({
      status: 'expired',
      dbStatus: 'trial',
      trialEndsAt: new Date('2020-01-01T00:00:00Z'),
      features: { knowledgeLibrary: true, knowledgeUpload: true },
    }),
  );
  assert.deepEqual(decision, { allowed: false, reason: 'trial_expired' });
});

test('evaluateKnowledgeUpload denies active org when manifest disabled upload', () => {
  const decision = evaluateKnowledgeUpload(
    makeCtx({ features: { knowledgeLibrary: true, knowledgeUpload: false } }),
  );
  assert.deepEqual(decision, { allowed: false, reason: 'feature_disabled' });
});

test('evaluateKnowledgeUpload prefers trial_expired over feature_disabled when both apply', () => {
  // If both apply, the more specific reason wins (status > feature flag).
  const decision = evaluateKnowledgeUpload(
    makeCtx({
      status: 'expired',
      dbStatus: 'expired',
      features: { knowledgeLibrary: true, knowledgeUpload: false },
    }),
  );
  assert.deepEqual(decision, { allowed: false, reason: 'trial_expired' });
});
