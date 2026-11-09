import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  hasExplicitOrgPackMapping,
  hasChatModelLabAccess,
  buildSeedAvatarUrl,
  isSafeSeedAvatarFilename,
  isSafeSeedPackName,
  parseOrgPackOverrides,
  resolveOrgProfileForOrg,
  resolveSeedFileCandidates,
  resolveSeedPackForOrg,
  resetSeedManifestCache,
  seedAvatarFilenameCandidates,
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

test('BMC UXR-CN org maps to bmc-uxr-cn Lei Jun B2B seed', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  const manifest = JSON.parse(
    readFileSync(join(process.cwd(), 'seed', 'manifest.json'), 'utf8'),
  ) as { orgPacks?: Record<string, string>; orgProfiles?: Record<string, { pack?: string; label?: string }> };
  assert.equal(resolveSeedPackForOrg('irik0fgyz836', manifest), 'bmc-uxr-cn');
  assert.equal(manifest.orgProfiles?.irik0fgyz836?.label, 'BMC UXR-CN');
  const seed = JSON.parse(
    readFileSync(join(process.cwd(), 'seed', 'packs', 'bmc-uxr-cn', 'seed-personas.json'), 'utf8'),
  ) as { personas: Array<{ id: string; name: string; avatar?: string; traits: { segment?: string } }> };
  assert.equal(seed.personas.length, 1);
  assert.equal(seed.personas[0]?.id, 'seed-b2b-lei-jun');
  assert.equal(seed.personas[0]?.name, '雷军');
  assert.equal(seed.personas[0]?.traits.segment, 'B2B');
  assert.equal(seed.personas[0]?.avatar, '/api/persona-avatars/seed/bmc-uxr-cn/Lei%20Jun.jpg');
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

test('hasChatModelLabAccess follows chatModelLabUsers configuration', () => {
  process.env.LOGTO_CHAT_MODEL_LAB_USER_IDS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';
  process.env.LOGTO_SEED_ORG_PACKS = '';
  assert.equal(
    hasChatModelLabAccess('lab-user', 'fixed', { chatModelLabUsers: ['lab-user'] }),
    true,
  );
  assert.equal(
    hasChatModelLabAccess('other-user', 'fixed', { chatModelLabUsers: ['lab-user'] }),
    false,
  );
  assert.equal(hasChatModelLabAccess('anyone', 'fixed', { chatModelLabUsers: [] }), false);
  assert.equal(hasChatModelLabAccess('anyone', 'all', { chatModelLabUsers: [] }), true);
  // Org lists no longer grant access.
  assert.equal(
    hasChatModelLabAccess('h1qqr3lc7om7', 'fixed', { chatModelTestOrgs: ['h1qqr3lc7om7'] }),
    false,
  );
});

test('buildSeedAvatarUrl namespaces avatars by seed pack', () => {
  assert.equal(
    buildSeedAvatarUrl('eb', 'Clara Convenience.jpg'),
    '/api/persona-avatars/seed/eb/Clara%20Convenience.jpg',
  );
});

test('isSafeSeedPackName rejects unsafe pack segments', () => {
  assert.equal(isSafeSeedPackName('eb'), true);
  assert.equal(isSafeSeedPackName('bu-consumer'), true);
  assert.equal(isSafeSeedPackName('../etc'), false);
  assert.equal(isSafeSeedPackName(''), false);
});

test('isSafeSeedAvatarFilename rejects path traversal', () => {
  assert.equal(isSafeSeedAvatarFilename('Clara Convenience.jpg'), true);
  assert.equal(isSafeSeedAvatarFilename('../secret.jpg'), false);
});

test('seedAvatarFilenameCandidates falls back from legacy svg URLs', () => {
  assert.deepEqual(
    seedAvatarFilenameCandidates('Clara Convenience.svg').slice(0, 2),
    ['Clara Convenience.svg', 'Clara Convenience.jpg'],
  );
});

/* ── Unified org profile resolution ──────────────────────────────────────── */

test('resolveOrgProfileForOrg uses orgProfiles with template reference', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';
  process.env.LOGTO_CHAT_MODEL_SWITCH_ORG_IDS = '';

  const manifest = {
    defaultPack: 'empty',
    orgProfileTemplates: {
      'eb-trial': { pack: 'eb', chatModelLab: false, fileUpload: false, label: 'EB Trial' },
      'eb-test': { pack: 'eb', chatModelLab: false, fileUpload: true, label: 'EB Test' },
    },
    orgProfiles: {
      'pqwpdg7esb4c': { profile: 'eb-trial' },
      'h1qqr3lc7om7': { profile: 'eb-test' },
    },
  };

  const trial = resolveOrgProfileForOrg('pqwpdg7esb4c', manifest);
  assert.equal(trial.pack, 'eb');
  assert.equal(trial.chatModelLab, false);
  assert.equal(trial.fileUpload, false);
  assert.equal(trial.label, 'EB Trial');
  assert.deepEqual(trial.knowledgeWriters, []);

  const testOrg = resolveOrgProfileForOrg('h1qqr3lc7om7', manifest);
  assert.equal(testOrg.pack, 'eb');
  assert.equal(testOrg.chatModelLab, false);
  assert.equal(testOrg.fileUpload, true);
  assert.equal(testOrg.label, 'EB Test');
});

test('resolveOrgProfileForOrg merges knowledgeWriters from templates', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';

  const manifest = {
    defaultPack: 'empty',
    orgProfileTemplates: {
      'hc-emea': {
        pack: 'hc-emea',
        fileUpload: false,
        knowledgeWriters: ['writer-a', ' writer-b ', 'writer-a'],
        label: 'HC EMEA',
      },
    },
    orgProfiles: {
      'hc-org': { profile: 'hc-emea' },
    },
  };

  const profile = resolveOrgProfileForOrg('hc-org', manifest);
  assert.equal(profile.fileUpload, false);
  assert.deepEqual(profile.knowledgeWriters, ['writer-a', 'writer-b']);
});

test('resolveOrgProfileForOrg entry knowledgeWriters replace template list', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';

  const manifest = {
    defaultPack: 'empty',
    orgProfileTemplates: {
      'hc-emea': {
        pack: 'hc-emea',
        fileUpload: false,
        knowledgeWriters: ['template-writer'],
      },
    },
    orgProfiles: {
      'hc-org': { profile: 'hc-emea', knowledgeWriters: ['entry-writer'] },
    },
  };

  const profile = resolveOrgProfileForOrg('hc-org', manifest);
  assert.deepEqual(profile.knowledgeWriters, ['entry-writer']);
});

test('resolveOrgProfileForOrg supports inline overrides without template', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';

  const manifest = {
    defaultPack: 'empty',
    orgProfiles: {
      'custom-org': { pack: 'default', chatModelLab: true, fileUpload: false },
    },
  };

  const profile = resolveOrgProfileForOrg('custom-org', manifest);
  assert.equal(profile.pack, 'default');
  assert.equal(profile.chatModelLab, true);
  assert.equal(profile.fileUpload, false);
});

test('resolveOrgProfileForOrg falls back to legacy orgPacks and chatModelTestOrgs', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';

  const manifest = {
    defaultPack: 'empty',
    orgPacks: { 'legacy-org': 'default' },
    chatModelTestOrgs: ['legacy-org'],
  };

  const profile = resolveOrgProfileForOrg('legacy-org', manifest);
  assert.equal(profile.pack, 'default');
  // Legacy org list still populates the deprecated profile.chatModelLab flag.
  assert.equal(profile.chatModelLab, true);
  // fileUpload defaults to true when not declared in orgProfiles
  assert.equal(profile.fileUpload, true);
});

test('resolveOrgProfileForOrg returns defaults for unknown org', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';
  process.env.LOGTO_SEED_DEFAULT_PACK = 'empty';

  const profile = resolveOrgProfileForOrg('unknown-org', { defaultPack: 'empty' });
  assert.equal(profile.pack, 'empty');
  assert.equal(profile.chatModelLab, false);
  assert.equal(profile.fileUpload, true);
});

test('resolveOrgProfileForOrg prefers env pack override over manifest', () => {
  process.env.LOGTO_SEED_ORG_PACKS = 'env-org:bu-enterprise';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';

  const manifest = {
    defaultPack: 'empty',
    orgProfiles: { 'env-org': { pack: 'eb' } },
  };

  const profile = resolveOrgProfileForOrg('env-org', manifest);
  assert.equal(profile.pack, 'bu-enterprise');
});

test('resolveOrgProfileForOrg prefers env chatModelLab override over manifest', () => {
  process.env.LOGTO_SEED_ORG_PACKS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = 'env-lab-org';

  const manifest = {
    defaultPack: 'empty',
    orgProfiles: { 'env-lab-org': { chatModelLab: false } },
  };

  const profile = resolveOrgProfileForOrg('env-lab-org', manifest);
  assert.equal(profile.chatModelLab, true);
});
