import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidChatModel,
  resolveChatModel,
  CHAT_MODELS,
  DEFAULT_CHAT_MODEL,
} from '../../src/config/chat-models.js';
import { env } from '../../src/config/env.js';
import {
  isValidCustomLlmApiUrl,
  resolveChatLlmRequest,
} from '../../src/config/chat-model-lab.js';
import {
  hasChatModelLabAccess,
  resetSeedManifestCache,
} from '../../src/plugins/db/seed-manifest.js';

test('isValidChatModel accepts known models', () => {
  for (const model of CHAT_MODELS) {
    assert.equal(isValidChatModel(model), true);
  }
  assert.equal(isValidChatModel('unknown-model'), false);
});

test('resolveChatModel falls back to env default when missing or invalid', () => {
  const expectedDefault = env.LLM_MODEL || DEFAULT_CHAT_MODEL;
  assert.equal(resolveChatModel(undefined), expectedDefault);
  assert.equal(resolveChatModel('not-a-model'), expectedDefault);
  assert.equal(resolveChatModel('qwen3.8-max'), 'qwen3.8-max');
  assert.equal(resolveChatModel('qwen3.8-flash'), 'qwen3.8-flash');
  assert.equal(resolveChatModel('deepseek-v4.1-flash'), 'deepseek-v4.1-flash');
  assert.equal(resolveChatModel('kimi-k3.1-pro'), 'kimi-k3.1-pro');
  assert.equal(resolveChatModel('gpt-6-sol'), 'gpt-6-sol');
  assert.equal(resolveChatModel('qwen3.7-flash'), expectedDefault);
  assert.equal(resolveChatModel('deepseek-v4-flash'), expectedDefault);
  assert.equal(resolveChatModel('kimi-k3'), expectedDefault);
  assert.equal(resolveChatModel('gpt-5.6-sol'), expectedDefault);
  assert.equal(resolveChatModel('glm-5.3'), expectedDefault);
  assert.equal(resolveChatModel('glm-5.3-flash'), expectedDefault);
});

test('gemini-4-hydrogen is the default chat model and is allowlisted', () => {
  assert.equal(DEFAULT_CHAT_MODEL, 'gemini-4-hydrogen');
  assert.equal(isValidChatModel('gemini-4-hydrogen'), true);
  assert.equal(resolveChatModel('gemini-4-hydrogen'), 'gemini-4-hydrogen');
});

test('isValidCustomLlmApiUrl accepts public https endpoints only', () => {
  assert.equal(isValidCustomLlmApiUrl('https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions'), true);
  assert.equal(isValidCustomLlmApiUrl('http://localhost:8080/v1/chat/completions'), false);
  assert.equal(isValidCustomLlmApiUrl('http://example.com/v1/chat/completions'), false);
  assert.equal(isValidCustomLlmApiUrl('ftp://example.com'), false);
});

test('isValidCustomLlmApiUrl rejects loopback and private-network hosts', () => {
  const blocked = [
    'https://localhost/v1/chat/completions',
    'https://api.localhost/v1/chat/completions',
    'https://127.0.0.1/v1/chat/completions',
    'https://127.1.2.3/v1/chat/completions',
    'https://[::1]/v1/chat/completions',
    'https://[::ffff:127.0.0.1]/v1/chat/completions',
    'https://10.0.0.5/v1/chat/completions',
    'https://172.16.0.1/v1/chat/completions',
    'https://172.31.255.255/v1/chat/completions',
    'https://192.168.1.1/v1/chat/completions',
    'https://169.254.169.254/latest/meta-data',
    'https://100.64.0.1/v1/chat/completions',
    'https://0.0.0.0/v1/chat/completions',
    'https://2130706433/v1/chat/completions', // integer form of 127.0.0.1
    'https://0x7f000001/v1/chat/completions',
    'https://printer.local/v1/chat/completions',
    'https://db.internal/v1/chat/completions',
    'https://[fd00::1]/v1/chat/completions',
    'https://[fe80::1]/v1/chat/completions',
  ];
  for (const url of blocked) {
    assert.equal(isValidCustomLlmApiUrl(url), false, url);
  }
  assert.equal(isValidCustomLlmApiUrl('https://172.32.0.1/v1/chat/completions'), true);
  assert.equal(isValidCustomLlmApiUrl('https://8.8.8.8/v1/chat/completions'), true);
});

test('resolveChatLlmRequest allows allowlisted models for non-lab orgs', () => {
  const result = resolveChatLlmRequest({ model: 'qwen3.8-max' }, false);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.config.model, 'qwen3.8-max');
  }
});

test('resolveChatLlmRequest rejects retired models instead of aliasing them', () => {
  const result = resolveChatLlmRequest({ model: 'qwen3.7-flash' }, false);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 400);
  }
});

test('resolveChatLlmRequest rejects custom endpoints for non-lab orgs', () => {
  const result = resolveChatLlmRequest({
    model: 'qwen3.8-max',
    llmApiUrl: 'https://example.com/v1/chat/completions',
  }, false);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 403);
  }
});

test('resolveChatLlmRequest never sends the default key to a custom URL', () => {
  const result = resolveChatLlmRequest({
    model: 'qwen3.8-max',
    llmApiUrl: 'https://attacker.example.com/v1/chat/completions',
  }, true);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 400);
    assert.match(result.error, /llmApiKey/);
  }
});

test('resolveChatLlmRequest rejects private-network lab URLs even with a key', () => {
  const result = resolveChatLlmRequest({
    llmApiUrl: 'https://169.254.169.254/latest/meta-data',
    llmApiKey: 'test-key',
  }, true);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 400);
    assert.equal(result.error, 'Invalid LLM API URL');
  }
});

test('resolveChatLlmRequest keeps default endpoint and key when no URL is given', () => {
  const result = resolveChatLlmRequest({}, true);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.config.apiUrl, env.LLM_API_URL);
    assert.equal(result.config.apiKey, env.LLM_API_KEY);
  }
});

test('resolveChatLlmRequest accepts lab overrides', () => {
  const result = resolveChatLlmRequest({
    model: 'qwen3.8-max',
    llmApiUrl: 'https://example.com/v1/chat/completions',
    llmApiKey: 'test-key',
  }, true);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.config.model, 'qwen3.8-max');
    assert.equal(result.config.apiUrl, 'https://example.com/v1/chat/completions');
    assert.equal(result.config.apiKey, 'test-key');
  }
});

const originalLabUserIds = process.env.LOGTO_CHAT_MODEL_LAB_USER_IDS;
const originalSwitchOrgIds = process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS;

test.after(() => {
  process.env.LOGTO_CHAT_MODEL_LAB_USER_IDS = originalLabUserIds;
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = originalSwitchOrgIds;
  resetSeedManifestCache();
});

test('hasChatModelLabAccess uses chatModelLabUsers from manifest', () => {
  process.env.LOGTO_CHAT_MODEL_LAB_USER_IDS = '';
  process.env.LOGTO_CHAT_MODEL_TEST_ORG_IDS = '';
  assert.equal(
    hasChatModelLabAccess('lab-user', 'fixed', { chatModelLabUsers: ['lab-user'] }),
    true,
  );
  assert.equal(
    hasChatModelLabAccess('other-user', 'fixed', { chatModelLabUsers: ['lab-user'] }),
    false,
  );
});

test('hasChatModelLabAccess returns true for super-org access mode', () => {
  assert.equal(hasChatModelLabAccess('any-user', 'all', { chatModelLabUsers: [] }), true);
});
