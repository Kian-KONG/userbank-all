import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import {
  hasExplicitOrgPackMapping,
  hasChatModelLabAccess,
  buildSeedAvatarUrl,
  isSafeSeedAvatarFilename,
  isSafeSeedPackName,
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

test('resolveSeedFileCandidates does not fall back when org has explicit pack mapping', async () => {
  process.env.LOGTO_SEED_ORG_PACKS = 'org-b:bu-enterprise';
  const candidates = await resolveSeedFileCandidates('org-b', 'personas');
  assert.equal(candidates.length, 1);
  assert.equal(
    candidates[0],
    join(process.cwd(), 'seed', 'packs', 'bu-enterprise', 'seed-personas.json'),
  );
});

test('resolveSeedFileCandidates does not fall back for empty pack orgs', async () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_SEED_DEFAULT_PACK = 'empty';
  const candidates = await resolveSeedFileCandidates('unknown-org', 'personas');
  assert.equal(candidates.length, 1);
  assert.equal(
    candidates[0],
    join(process.cwd(), 'seed', 'packs', 'empty', 'seed-personas.json'),
  );
});

test('hasExplicitOrgPackMapping detects manifest and env overrides', () => {
  process.env.LOGTO_SEED_ORG_PACKS = 'org-env:default';
  assert.equal(hasExplicitOrgPackMapping('org-env', { orgPacks: {} }), true);
  assert.equal(
    hasExplicitOrgPackMapping('org-file', { orgPacks: { 'org-file': 'default' } }),
    true,
  );
  assert.equal(hasExplicitOrgPackMapping('unknown', { orgPacks: {} }), false);
});

test('hasChatModelLabAccess follows chatModelTestOrgs configuration', () => {
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';
  process.env.LOGTO_SEED_ORG_PACKS = '';
  assert.equal(
    hasChatModelLabAccess('h1qqr3lc7om7', 'fixed', { chatModelTestOrgs: ['h1qqr3lc7om7'] }),
    true,
  );
  assert.equal(hasChatModelLabAccess('random-org', 'fixed', { chatModelTestOrgs: [] }), false);
  assert.equal(hasChatModelLabAccess('random-org', 'all', { chatModelTestOrgs: [] }), true);
});

test('buildSeedAvatarUrl namespaces avatars by seed pack', () => {
  assert.equal(
    buildSeedAvatarUrl('eb', 'Clara Convenience.svg'),
    '/api/persona-avatars/seed/eb/Clara%20Convenience.svg',
  );
});

test('isSafeSeedPackName rejects unsafe pack segments', () => {
  assert.equal(isSafeSeedPackName('eb'), true);
  assert.equal(isSafeSeedPackName('bu-consumer'), true);
  assert.equal(isSafeSeedPackName('../etc'), false);
  assert.equal(isSafeSeedPackName(''), false);
});

test('isSafeSeedAvatarFilename rejects path traversal', () => {
  assert.equal(isSafeSeedAvatarFilename('Clara Convenience.svg'), true);
  assert.equal(isSafeSeedAvatarFilename('../secret.svg'), false);
});
