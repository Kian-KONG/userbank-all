import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isKnowledgeLibraryDisabled,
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
