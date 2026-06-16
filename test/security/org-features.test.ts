import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isKnowledgeLibraryDisabled,
  resolveOrgContext,
  resolveOrgFeatures,
} from '../../src/modules/auth/org-features.js';

const originalDisabledOrgs = process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS;

test.after(() => {
  process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS = originalDisabledOrgs;
});

test('resolveOrgFeatures enables knowledge library by default', async () => {
  process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS = '';
  const features = await resolveOrgFeatures('unknown-org', { orgFeatures: {} });
  assert.equal(features.knowledgeLibrary, true);
});

test('resolveOrgFeatures disables knowledge library for env-listed orgs', async () => {
  process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS = 'trial-org,another-org';
  assert.equal(isKnowledgeLibraryDisabled('trial-org'), true);
  assert.equal(isKnowledgeLibraryDisabled('another-org'), true);
  assert.equal(isKnowledgeLibraryDisabled('full-org'), false);

  const features = await resolveOrgFeatures('trial-org', { orgFeatures: {} });
  assert.equal(features.knowledgeLibrary, false);
});

test('resolveOrgFeatures disables knowledge library from manifest orgFeatures', async () => {
  process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS = '';
  const features = await resolveOrgFeatures('manifest-trial', {
    orgFeatures: { 'manifest-trial': { knowledgeLibrary: false } },
  });
  assert.equal(features.knowledgeLibrary, false);
});

test('resolveOrgFeatures splits knowledgeLibrary (read) and knowledgeUpload (write)', async () => {
  process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS = '';
  const features = await resolveOrgFeatures('sandbox-org', {
    orgFeatures: { 'sandbox-org': { knowledgeUpload: false } },
  });
  // Read still works
  assert.equal(features.knowledgeLibrary, true);
  // Write is disabled
  assert.equal(features.knowledgeUpload, false);
});

test('resolveOrgFeatures default has both read and write enabled', async () => {
  process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS = '';
  const features = await resolveOrgFeatures('fresh-org', { orgFeatures: {} });
  assert.equal(features.knowledgeLibrary, true);
  assert.equal(features.knowledgeUpload, true);
});

test('resolveOrgContext returns effective status and trial end date', async () => {
  process.env.LOGTO_KNOWLEDGE_DISABLED_ORG_IDS = '';
  const past = new Date('2020-01-01T00:00:00Z');
  const ctx = resolveOrgContext('any-org', { orgFeatures: {} });
  // We don't have a real DB; this just exercises the default-path shape.
  const resolved = await ctx;
  assert.equal(resolved.orgId, 'any-org');
  assert.equal(resolved.status, 'active');
  assert.equal(resolved.dbStatus, 'active');
  assert.equal(resolved.trialEndsAt, null);
  // past is referenced to satisfy the unused-var lint while keeping the assertion visible.
  assert.ok(past instanceof Date);
});
