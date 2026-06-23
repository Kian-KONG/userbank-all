import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  isValidChatModel,
  resolveChatModel,
  CHAT_MODELS,
  DEFAULT_CHAT_MODEL,
} from '../../src/config/chat-models.js';
import {
  isChatModelSwitchEnabled,
  resetRestrictedOrgsCache,
} from '../../src/config/restricted-orgs.js';

test('isValidChatModel accepts known models', () => {
  for (const model of CHAT_MODELS) {
    assert.equal(isValidChatModel(model), true);
  }
  assert.equal(isValidChatModel('unknown-model'), false);
});

test('resolveChatModel falls back to env default when missing or invalid', () => {
  assert.equal(resolveChatModel(undefined), DEFAULT_CHAT_MODEL);
  assert.equal(resolveChatModel('not-a-model'), DEFAULT_CHAT_MODEL);
  assert.equal(resolveChatModel('qwen3.7-max'), 'qwen3.7-max');
});

const originalPath = process.env.RESTRICTED_ORGS_PATH;
let tempDir: string;
let tempFile: string;

test.before(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'chat-model-switch-'));
  tempFile = join(tempDir, 'restricted-orgs.json');
  process.env.RESTRICTED_ORGS_PATH = tempFile;
  resetRestrictedOrgsCache();
});

test.after(async () => {
  if (originalPath === undefined) delete process.env.RESTRICTED_ORGS_PATH;
  else process.env.RESTRICTED_ORGS_PATH = originalPath;
  resetRestrictedOrgsCache();
  if (tempDir) await rm(tempDir, { recursive: true, force: true }).catch(() => {});
});

test('isChatModelSwitchEnabled returns false for unknown orgs', async () => {
  await writeFile(tempFile, JSON.stringify({ chatModelSwitchEnabled: [] }), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isChatModelSwitchEnabled('regular-org'), false);
});

test('isChatModelSwitchEnabled returns true for allowlisted orgs', async () => {
  await writeFile(tempFile, JSON.stringify({ chatModelSwitchEnabled: ['pilot-org'] }), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isChatModelSwitchEnabled('pilot-org'), true);
  assert.equal(await isChatModelSwitchEnabled('other-org'), false);
});

test('isChatModelSwitchEnabled returns true for super-org access mode', async () => {
  await writeFile(tempFile, JSON.stringify({ chatModelSwitchEnabled: [] }), 'utf-8');
  resetRestrictedOrgsCache();
  assert.equal(await isChatModelSwitchEnabled('any-org', 'all'), true);
});
