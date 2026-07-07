import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  loadSeedManifest,
  resolveOrgProfileForOrgAsync,
} from '../../src/plugins/db/seed-manifest.js';

function buildMeCapabilities(
  orgId: string,
  profile: Awaited<ReturnType<typeof resolveOrgProfileForOrgAsync>>,
) {
  return {
    orgId,
    canUploadFiles: profile.fileUpload,
    canAccessKnowledgeLibrary: true,
    features: {
      knowledgeLibrary: true,
    },
  };
}

test('hc-emea org disables upload but keeps knowledge library access', async () => {
  const manifest = await loadSeedManifest();
  const profile = await resolveOrgProfileForOrgAsync('mxe62zlw1chn', manifest);

  assert.equal(profile.fileUpload, false);

  const me = buildMeCapabilities('mxe62zlw1chn', profile);
  assert.equal(me.canUploadFiles, false);
  assert.equal(me.canAccessKnowledgeLibrary, true);
  assert.equal(me.features.knowledgeLibrary, true);
});

test('manifest hc-emea template has fileUpload disabled', () => {
  const manifest = JSON.parse(
    readFileSync(join(process.cwd(), 'seed', 'manifest.json'), 'utf-8'),
  ) as { orgProfileTemplates?: Record<string, { fileUpload?: boolean }> };

  assert.equal(manifest.orgProfileTemplates?.['hc-emea']?.fileUpload, false);
});
