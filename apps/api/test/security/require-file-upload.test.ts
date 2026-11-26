import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LogtoUser } from '../../src/modules/auth/logto.js';

// Enable the upload feature gate BEFORE importing src modules: env is parsed
// once at import time (upload is disabled by default since indexing moved to
// userbank-rag). Static imports would be hoisted above this assignment.
const originalUploadEnabled = process.env.KNOWLEDGE_UPLOAD_ENABLED;
process.env.KNOWLEDGE_UPLOAD_ENABLED = 'true';

const { requireFileUpload } = await import('../../src/modules/auth/guards.js');
const {
  isFileUploadDisabled,
  resetRestrictedOrgsCache,
} = await import('../../src/config/restricted-orgs.js');
const {
  resetSeedManifestCache,
} = await import('../../src/plugins/db/seed-manifest.js');

function makeReply() {
  const reply = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    send(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return reply as unknown as import('fastify').FastifyReply;
}

function makeUser(orgId?: string, sub = 'test-sub'): LogtoUser {
  return {
    sub,
    email: 't@example.com',
    orgId: orgId ?? null,
    accessMode: 'fixed',
  };
}

const originalRestrictedPath = process.env.RESTRICTED_ORGS_PATH;
const originalManifestPath = process.env.LOGTO_SEED_MANIFEST_PATH;
let tempDir: string;
let restrictedFile: string;
let manifestFile: string;

test.before(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'knowledge-writers-'));
  restrictedFile = join(tempDir, 'restricted-orgs.json');
  manifestFile = join(tempDir, 'manifest.json');
  process.env.RESTRICTED_ORGS_PATH = restrictedFile;
  process.env.LOGTO_SEED_MANIFEST_PATH = manifestFile;
  await writeFile(restrictedFile, JSON.stringify({ uploadDisabled: [] }), 'utf-8');
  await writeFile(manifestFile, JSON.stringify({ defaultPack: 'empty' }), 'utf-8');
  resetRestrictedOrgsCache();
  resetSeedManifestCache();
});

test.after(async () => {
  if (originalRestrictedPath === undefined) delete process.env.RESTRICTED_ORGS_PATH;
  else process.env.RESTRICTED_ORGS_PATH = originalRestrictedPath;
  if (originalManifestPath === undefined) delete process.env.LOGTO_SEED_MANIFEST_PATH;
  else process.env.LOGTO_SEED_MANIFEST_PATH = originalManifestPath;
  if (originalUploadEnabled === undefined) delete process.env.KNOWLEDGE_UPLOAD_ENABLED;
  else process.env.KNOWLEDGE_UPLOAD_ENABLED = originalUploadEnabled;
  resetRestrictedOrgsCache();
  resetSeedManifestCache();
  if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => {});
});

test('isFileUploadDisabled returns false for unknown orgs (empty file)', async () => {
  await writeFile(restrictedFile, JSON.stringify({ uploadDisabled: [] }), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isFileUploadDisabled('any-org'), false);
});

test('isFileUploadDisabled returns true for orgs in the disabled list', async () => {
  await writeFile(restrictedFile, JSON.stringify({ uploadDisabled: ['trial-org-1', 'trial-org-2'] }), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isFileUploadDisabled('trial-org-1'), true);
  assert.equal(await isFileUploadDisabled('trial-org-2'), true);
  assert.equal(await isFileUploadDisabled('regular-org'), false);
});

test('isFileUploadDisabled is tolerant of whitespace and missing fields', async () => {
  await writeFile(restrictedFile, JSON.stringify({}), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isFileUploadDisabled('any-org'), false);
});

test('requireFileUpload returns 403 FILE_UPLOAD_DISABLED when user is not a writer', async () => {
  await writeFile(restrictedFile, JSON.stringify({ uploadDisabled: [] }), 'utf-8');
  await writeFile(manifestFile, JSON.stringify({
    defaultPack: 'empty',
    orgProfileTemplates: {
      'open-org': { pack: 'empty', fileUpload: true },
    },
    orgProfiles: {
      'regular-org': { profile: 'open-org' },
    },
  }), 'utf-8');
  resetRestrictedOrgsCache();
  resetSeedManifestCache();
  const reply = makeReply();
  const orgId = await requireFileUpload(makeUser('regular-org'), reply);
  assert.equal(orgId, null);
  assert.equal(reply.statusCode, 403);
  assert.deepEqual((reply as unknown as { body: unknown }).body, { error: 'FILE_UPLOAD_DISABLED' });
});

test('requireFileUpload returns the orgId for knowledge writers', async () => {
  await writeFile(restrictedFile, JSON.stringify({ uploadDisabled: [] }), 'utf-8');
  await writeFile(manifestFile, JSON.stringify({
    defaultPack: 'empty',
    orgProfileTemplates: {
      'writer-org': { pack: 'empty', fileUpload: true, knowledgeWriters: ['writer-sub'] },
    },
    orgProfiles: {
      'regular-org': { profile: 'writer-org' },
    },
  }), 'utf-8');
  resetRestrictedOrgsCache();
  resetSeedManifestCache();
  const reply = makeReply();
  const orgId = await requireFileUpload(makeUser('regular-org', 'writer-sub'), reply);
  assert.equal(orgId, 'regular-org');
  assert.equal(reply.statusCode, 200);
});

test('requireFileUpload returns 403 FILE_UPLOAD_DISABLED for restricted orgs', async () => {
  await writeFile(restrictedFile, JSON.stringify({ uploadDisabled: ['trial-org'] }), 'utf-8');
  await writeFile(manifestFile, JSON.stringify({
    defaultPack: 'empty',
    orgProfiles: {
      'trial-org': { pack: 'empty', fileUpload: false },
    },
  }), 'utf-8');
  resetRestrictedOrgsCache();
  resetSeedManifestCache();
  const reply = makeReply();
  const orgId = await requireFileUpload(makeUser('trial-org'), reply);
  assert.equal(orgId, null);
  assert.equal(reply.statusCode, 403);
  assert.deepEqual((reply as unknown as { body: unknown }).body, { error: 'FILE_UPLOAD_DISABLED' });
});

test('requireFileUpload allows knowledgeWriters when fileUpload is false', async () => {
  const writerManifest = {
    defaultPack: 'empty',
    orgProfileTemplates: {
      'hc-emea': {
        pack: 'hc-emea',
        fileUpload: false,
        knowledgeWriters: ['writer-sub'],
      },
    },
    orgProfiles: {
      'hc-org': { profile: 'hc-emea' },
    },
  };

  await writeFile(restrictedFile, JSON.stringify({ uploadDisabled: [] }), 'utf-8');
  await writeFile(manifestFile, JSON.stringify(writerManifest), 'utf-8');
  process.env.LOGTO_SEED_MANIFEST_PATH = manifestFile;
  process.env.RESTRICTED_ORGS_PATH = restrictedFile;
  resetRestrictedOrgsCache();
  resetSeedManifestCache();

  const {
    canWriteKnowledge,
    loadSeedManifest,
    resolveOrgProfileForOrgAsync,
  } = await import('../../src/plugins/db/seed-manifest.js');

  const loaded = await loadSeedManifest();
  assert.deepEqual(loaded?.orgProfiles, writerManifest.orgProfiles);
  const profile = await resolveOrgProfileForOrgAsync('hc-org', loaded);
  assert.equal(profile.fileUpload, false);
  assert.deepEqual(profile.knowledgeWriters, ['writer-sub']);
  assert.equal(await canWriteKnowledge('hc-org', 'writer-sub'), true);
  assert.equal(await canWriteKnowledge('hc-org', 'other-sub'), false);

  const allowed = makeReply();
  assert.equal(await requireFileUpload(makeUser('hc-org', 'writer-sub'), allowed), 'hc-org');
  assert.equal(allowed.statusCode, 200);

  const denied = makeReply();
  assert.equal(await requireFileUpload(makeUser('hc-org', 'other-sub'), denied), null);
  assert.equal(denied.statusCode, 403);
  assert.deepEqual((denied as unknown as { body: unknown }).body, { error: 'FILE_UPLOAD_DISABLED' });
});

test('requireFileUpload returns 403 when orgId is missing', async () => {
  const reply = makeReply();
  const orgId = await requireFileUpload(makeUser(undefined), reply);
  assert.equal(orgId, null);
  assert.equal(reply.statusCode, 403);
});

test('canWriteKnowledge denies everyone when KNOWLEDGE_UPLOAD_ENABLED is off', async () => {
  // env is parsed once at import time, so simulate a disabled deployment by
  // re-importing the module graph with a fresh cache-busting query string.
  const original = process.env.KNOWLEDGE_UPLOAD_ENABLED;
  process.env.KNOWLEDGE_UPLOAD_ENABLED = 'false';
  try {
    const bust = `?upload-disabled=${Date.now()}`;
    const { canWriteKnowledge } = await import(`../../src/plugins/db/seed-manifest.js${bust}`);
    assert.equal(await canWriteKnowledge('regular-org', 'writer-sub'), false);
  } finally {
    if (original === undefined) delete process.env.KNOWLEDGE_UPLOAD_ENABLED;
    else process.env.KNOWLEDGE_UPLOAD_ENABLED = original;
  }
});
