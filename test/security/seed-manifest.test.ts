import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import {
  parseOrgPackOverrides,
  resolveSeedFileCandidates,
  resolveSeedPackForOrg,
  resetSeedManifestCache,
} from '../../src/plugins/db/seed-manifest.js';

const originalOrgPacks = process.env.LOGTO_SEED_ORG_PACKS;
const originalDefaultPack = process.env.LOGTO_SEED_DEFAULT_PACK;

test.after(() => {
  process.env.LOGTO_SEED_ORG_PACKS = originalOrgPacks;
  process.env.LOGTO_SEED_DEFAULT_PACK = originalDefaultPack;
  resetSeedManifestCache();
});

test('parseOrgPackOverrides supports colon and equals separators', () => {
  assert.deepEqual(
    parseOrgPackOverrides('org-a:bu-consumer,org-b=bu-enterprise'),
    {
      'org-a': 'bu-consumer',
      'org-b': 'bu-enterprise',
    },
  );
});

test('resolveSeedPackForOrg uses manifest mapping', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  const pack = resolveSeedPackForOrg('rko7oeoqnt36', {
    defaultPack: 'default',
    orgPacks: { 'rko7oeoqnt36': 'bu-consumer' },
  });
  assert.equal(pack, 'bu-consumer');
});

test('resolveSeedPackForOrg prefers env override over manifest', () => {
  process.env.LOGTO_SEED_ORG_PACKS = 'rko7oeoqnt36:bu-enterprise';
  const pack = resolveSeedPackForOrg('rko7oeoqnt36', {
    defaultPack: 'default',
    orgPacks: { 'rko7oeoqnt36': 'bu-consumer' },
  });
  assert.equal(pack, 'bu-enterprise');
});

test('resolveSeedPackForOrg falls back to default pack', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_SEED_DEFAULT_PACK = 'default';
  const pack = resolveSeedPackForOrg('unknown-org', {
    defaultPack: 'default',
    orgPacks: {},
  });
  assert.equal(pack, 'default');
});

test('resolveSeedFileCandidates prioritizes org pack before default pack', async () => {
  process.env.LOGTO_SEED_ORG_PACKS = 'org-b:bu-enterprise';
  const candidates = await resolveSeedFileCandidates('org-b', 'personas');
  assert.equal(
    candidates[0],
    join(process.cwd(), 'seed', 'packs', 'bu-enterprise', 'seed-personas.json'),
  );
  assert.ok(
    candidates.includes(join(process.cwd(), 'seed', 'packs', 'default', 'seed-personas.json')),
  );
});
