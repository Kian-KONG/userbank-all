import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  canWriteKnowledge,
  isKnowledgeWriter,
  loadSeedManifest,
  resolveOrgProfileForOrgAsync,
} from '../../src/plugins/db/seed-manifest.js';

// buildMeCapabilities mirrors me.routes.ts: the KNOWLEDGE_UPLOAD_ENABLED env
// gate wraps the writer/profile checks (upload is disabled by default).
const uploadEnabled = process.env.KNOWLEDGE_UPLOAD_ENABLED === 'true'
  || process.env.KNOWLEDGE_UPLOAD_ENABLED === '1'
  || process.env.KNOWLEDGE_UPLOAD_ENABLED === 'yes';

async function buildMeCapabilities(orgId: string, userSub: string) {
  const manifest = await loadSeedManifest();
  const profile = await resolveOrgProfileForOrgAsync(orgId, manifest);

  return {
    orgId,
    canUploadFiles: uploadEnabled ? await canWriteKnowledge(orgId, userSub) : false,
    orgFileUploadEnabled: uploadEnabled ? profile.fileUpload : false,
    canManageOrgKnowledge: uploadEnabled ? isKnowledgeWriter(profile, userSub, manifest) : false,
    canAccessKnowledgeLibrary: true,
    features: {
      knowledgeLibrary: true,
    },
  };
}

test('hc-emea org disables open upload for non-writers but keeps knowledge library access', async () => {
  const manifest = await loadSeedManifest();
  const profile = await resolveOrgProfileForOrgAsync('mxe62zlw1chn', manifest);

  assert.equal(profile.fileUpload, false);

  const me = await buildMeCapabilities('mxe62zlw1chn', 'random-user-sub');
  assert.equal(me.canUploadFiles, false);
  assert.equal(me.canManageOrgKnowledge, false);
  assert.equal(me.canAccessKnowledgeLibrary, true);
  assert.equal(me.features.knowledgeLibrary, true);
});

test('default knowledge writers can upload on hc-emea despite fileUpload false', async () => {
  const me = await buildMeCapabilities('mxe62zlw1chn', 'prian6in9pnr');
  // Writer resolution still applies; the deployment-wide upload gate decides
  // whether it surfaces in /me (KNOWLEDGE_UPLOAD_ENABLED, default off).
  assert.equal(me.canUploadFiles, uploadEnabled);
  assert.equal(me.canManageOrgKnowledge, uploadEnabled);
  assert.equal(me.canAccessKnowledgeLibrary, true);
});

test('hc-apac org uses the HC APAC label', async () => {
  const manifest = JSON.parse(
    readFileSync(join(process.cwd(), 'seed', 'manifest.json'), 'utf-8'),
  ) as { orgProfiles?: Record<string, { profile?: string }>; orgProfileTemplates?: Record<string, { label?: string }> };
  for (const orgId of ['zaofo1ku2q5w', 'fc1mfa903ayh'] as const) {
    const profile = await resolveOrgProfileForOrgAsync(orgId, manifest);
    assert.equal(profile.label, 'HC APAC');
    assert.equal(profile.pack, 'hc-apac');
    assert.equal(manifest.orgProfiles?.[orgId]?.profile, 'hc-apac');
  }
  assert.equal(manifest.orgProfileTemplates?.['hc-apac']?.label, 'HC APAC');
});

test('manifest hc-emea template has fileUpload disabled', () => {
  const manifest = JSON.parse(
    readFileSync(join(process.cwd(), 'seed', 'manifest.json'), 'utf-8'),
  ) as { orgProfileTemplates?: Record<string, { fileUpload?: boolean }> };

  assert.equal(manifest.orgProfileTemplates?.['hc-emea']?.fileUpload, false);
});
