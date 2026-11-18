import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LAB_KEY_REQUIRED_MESSAGE,
  resolveChatLlmPayload,
} from '../src/features/chat/model/chat-llm.ts';
import type { MeResponse } from '../src/types/org.ts';

function me(overrides: Partial<MeResponse> = {}): MeResponse {
  return {
    orgId: 'org-1',
    canUploadFiles: false,
    canEditSystemPrompt: false,
    canAccessChatModelLab: false,
    canSwitchChatModel: false,
    chatModels: ['gemini-3.7-flash', 'gpt-6-sol'],
    defaultLlmApiUrl: '',
    ...overrides,
  };
}

const labPayload = {
  model: 'gpt-6-astra' as const,
  llmApiUrl: 'https://llm.example/v1',
  llmApiKey: 'secret',
};

test('an enabled lab config wins as a whole, including the model', () => {
  const resolution = resolveChatLlmPayload({
    me: me({ canAccessChatModelLab: true }),
    hasOrg: true,
    labPayload,
    composerModel: 'gemini-3.7-flash',
  });
  assert.deepEqual(resolution, { kind: 'ready', payload: labPayload });
});

test('canSwitchChatModel also grants lab access', () => {
  const resolution = resolveChatLlmPayload({
    me: me({ canSwitchChatModel: true }),
    hasOrg: true,
    labPayload: { model: 'gpt-6-luna' },
    composerModel: 'gemini-3.7-flash',
  });
  assert.deepEqual(resolution, { kind: 'ready', payload: { model: 'gpt-6-luna' } });
});

test('a lab config without permission falls back to the composer model', () => {
  const resolution = resolveChatLlmPayload({
    me: me(),
    hasOrg: true,
    labPayload,
    composerModel: 'gpt-6-sol',
  });
  assert.deepEqual(resolution, { kind: 'ready', payload: { model: 'gpt-6-sol' } });
});

test('unknown org features with a lab config report pending instead of dropping it', () => {
  const resolution = resolveChatLlmPayload({
    me: undefined,
    hasOrg: true,
    labPayload,
    composerModel: 'gemini-3.7-flash',
  });
  assert.deepEqual(resolution, { kind: 'pending' });
});

test('unknown org features without a lab config also wait for the allowlist', () => {
  const resolution = resolveChatLlmPayload({
    me: undefined,
    hasOrg: true,
    labPayload: undefined,
    composerModel: 'gemini-3.7-flash',
  });
  assert.deepEqual(resolution, { kind: 'pending' });
});

test('no-org sessions keep sending with the composer model', () => {
  const resolution = resolveChatLlmPayload({
    me: undefined,
    hasOrg: false,
    labPayload: undefined,
    composerModel: 'gemini-3.7-flash',
  });
  assert.deepEqual(resolution, { kind: 'ready', payload: { model: 'gemini-3.7-flash' } });
});

test('a custom lab URL without a key is rejected before hitting the API 400', () => {
  const resolution = resolveChatLlmPayload({
    me: me({ canAccessChatModelLab: true }),
    hasOrg: true,
    labPayload: { model: 'gpt-6-astra', llmApiUrl: 'https://llm.example/v1' },
    composerModel: 'gemini-3.7-flash',
  });
  assert.deepEqual(resolution, { kind: 'error', message: LAB_KEY_REQUIRED_MESSAGE });
});

test('a lab key without a custom URL is still allowed', () => {
  const resolution = resolveChatLlmPayload({
    me: me({ canAccessChatModelLab: true }),
    hasOrg: true,
    labPayload: { model: 'gpt-6-astra', llmApiKey: 'secret' },
    composerModel: 'gemini-3.7-flash',
  });
  assert.deepEqual(resolution, {
    kind: 'ready',
    payload: { model: 'gpt-6-astra', llmApiKey: 'secret' },
  });
});