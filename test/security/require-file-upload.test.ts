import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, unlink, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { requireFileUpload } from '../../src/modules/auth/guards.js';
import {
  isFileUploadDisabled,
  resetRestrictedOrgsCache,
} from '../../src/config/restricted-orgs.js';
import type { LogtoUser } from '../../src/modules/auth/logto.js';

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

function makeUser(orgId?: string): LogtoUser {
  return {
    sub: 'test-sub',
    email: 't@example.com',
    orgId,
    orgName: 'test-org',
    isSuperOrg: false,
  };
}

const originalPath = process.env.RESTRICTED_ORGS_PATH;
let tempDir: string;
let tempFile: string;

test.before(async () => {
  tempDir = await import('node:fs/promises').then((m) => m.mkdtemp(join(tmpdir(), 'restricted-orgs-')));
  tempFile = join(tempDir, 'restricted-orgs.json');
  process.env.RESTRICTED_ORGS_PATH = tempFile;
  resetRestrictedOrgsCache();
});

test.after(async () => {
  if (originalPath === undefined) delete process.env.RESTRICTED_ORGS_PATH;
  else process.env.RESTRICTED_ORGS_PATH = originalPath;
  resetRestrictedOrgsCache();
  if (tempFile) await unlink(tempFile).catch(() => {});
  if (tempDir) await import('node:fs/promises').then((m) => m.rmdir(tempDir).catch(() => {}));
});

test('isFileUploadDisabled returns false for unknown orgs (empty file)', async () => {
  await writeFile(tempFile, JSON.stringify({ uploadDisabled: [] }), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isFileUploadDisabled('any-org'), false);
});

test('isFileUploadDisabled returns true for orgs in the disabled list', async () => {
  await writeFile(tempFile, JSON.stringify({ uploadDisabled: ['trial-org-1', 'trial-org-2'] }), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isFileUploadDisabled('trial-org-1'), true);
  assert.equal(await isFileUploadDisabled('trial-org-2'), true);
  assert.equal(await isFileUploadDisabled('regular-org'), false);
});

test('isFileUploadDisabled is tolerant of whitespace and missing fields', async () => {
  await writeFile(tempFile, JSON.stringify({}), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isFileUploadDisabled('any-org'), false);
});

test('requireFileUpload returns the orgId for non-restricted orgs', async () => {
  await writeFile(tempFile, JSON.stringify({ uploadDisabled: [] }), 'utf-8');
  resetRestrictedOrgsCache();
  const reply = makeReply();
  const orgId = await requireFileUpload(makeUser('regular-org'), reply);
  assert.equal(orgId, 'regular-org');
  assert.equal(reply.statusCode, 200);
});

test('requireFileUpload returns 403 FILE_UPLOAD_DISABLED for restricted orgs', async () => {
  await writeFile(tempFile, JSON.stringify({ uploadDisabled: ['trial-org'] }), 'utf-8');
  resetRestrictedOrgsCache();
  const reply = makeReply();
  const orgId = await requireFileUpload(makeUser('trial-org'), reply);
  assert.equal(orgId, null);
  assert.equal(reply.statusCode, 403);
  assert.deepEqual((reply as unknown as { body: unknown }).body, { error: 'FILE_UPLOAD_DISABLED' });
});

test('requireFileUpload returns 403 when orgId is missing', async () => {
  const reply = makeReply();
  const orgId = await requireFileUpload(makeUser(undefined), reply);
  assert.equal(orgId, null);
  assert.equal(reply.statusCode, 403);
});
