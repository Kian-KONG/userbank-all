import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChatLlmPayload,
  clearAllChatModelLabConfigs,
  clearChatModelLabConfig,
  persistChatModelLabConfig,
  readChatModelLabConfig,
} from '../src/lib/chat-model-lab.ts';
import {
  clearComposerChatModels,
  persistComposerChatModel,
  readComposerChatModel,
} from '../src/lib/chat-models.ts';

class MemoryStorage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

const local = new MemoryStorage();
const session = new MemoryStorage();
Object.assign(globalThis, { localStorage: local, sessionStorage: session });

test.beforeEach(() => {
  local.clear();
  session.clear();
});

test('lab config persists to sessionStorage, never localStorage', () => {
  persistChatModelLabConfig('org-1', {
    model: 'gpt-6-sol',
    apiUrl: 'https://llm.example/v1',
    apiKey: 'secret-key',
  });
  assert.equal(local.getItem('chatModelLabByOrg'), null);
  const stored = JSON.parse(session.getItem('chatModelLabByOrg')!);
  assert.equal(stored['org-1'].apiKey, 'secret-key');
  const config = readChatModelLabConfig('org-1');
  assert.equal(config?.model, 'gpt-6-sol');
  assert.equal(config?.apiKey, 'secret-key');
});

test('legacy localStorage lab config is migrated once and deleted', () => {
  local.setItem('chatModelLabByOrg', JSON.stringify({
    'org-1': { model: 'gpt-6-sol', apiUrl: 'https://llm.example/v1', apiKey: 'legacy-key' },
  }));
  const config = readChatModelLabConfig('org-1');
  assert.equal(config?.apiKey, 'legacy-key');
  assert.equal(local.getItem('chatModelLabByOrg'), null);
  assert.ok(session.getItem('chatModelLabByOrg'));
  // A second read must not resurrect or overwrite anything.
  assert.equal(readChatModelLabConfig('org-1')?.apiKey, 'legacy-key');
});

test('legacy chatModelByOrg map is consumed and removed', () => {
  local.setItem('chatModelByOrg', JSON.stringify({ 'org-1': 'gpt-6-sol' }));
  const config = readChatModelLabConfig('org-1');
  assert.equal(config?.model, 'gpt-6-sol');
  assert.equal(local.getItem('chatModelByOrg'), null);
});

test('buildChatLlmPayload carries the lab model, url and key together', () => {
  persistChatModelLabConfig('org-1', {
    model: 'gpt-6-astra',
    apiUrl: ' https://llm.example/v1 ',
    apiKey: ' secret-key ',
  });
  assert.deepEqual(buildChatLlmPayload('org-1'), {
    model: 'gpt-6-astra',
    llmApiUrl: 'https://llm.example/v1',
    llmApiKey: 'secret-key',
  });
});

test('buildChatLlmPayload omits empty url/key but keeps the lab model', () => {
  persistChatModelLabConfig('org-1', { model: 'gpt-6-luna', apiUrl: '', apiKey: '' });
  assert.deepEqual(buildChatLlmPayload('org-1'), { model: 'gpt-6-luna' });
  assert.equal(buildChatLlmPayload('org-2'), undefined);
  assert.equal(buildChatLlmPayload(null), undefined);
});

test('clearChatModelLabConfig removes only the given org', () => {
  persistChatModelLabConfig('org-1', { model: 'gpt-6-sol', apiUrl: '', apiKey: 'k1' });
  persistChatModelLabConfig('org-2', { model: 'gpt-6-sol', apiUrl: '', apiKey: 'k2' });
  clearChatModelLabConfig('org-1');
  assert.equal(readChatModelLabConfig('org-1'), null);
  assert.equal(readChatModelLabConfig('org-2')?.apiKey, 'k2');
});

test('logout clears lab configs (both storages) and composer choices', () => {
  persistChatModelLabConfig('org-1', { model: 'gpt-6-sol', apiUrl: '', apiKey: 'k1' });
  local.setItem('chatModelLabByOrg', '{"org-9":{"apiKey":"stale"}}');
  local.setItem('chatModelByOrg', '{"org-9":"gpt-6-sol"}');
  persistComposerChatModel('org-1', 'gpt-6-sol');

  clearAllChatModelLabConfigs();
  clearComposerChatModels();

  assert.equal(session.getItem('chatModelLabByOrg'), null);
  assert.equal(local.getItem('chatModelLabByOrg'), null);
  assert.equal(local.getItem('chatModelByOrg'), null);
  assert.equal(local.getItem('chatComposerModelByOrg'), null);
  assert.equal(readComposerChatModel('org-1'), 'gemini-4-hydrogen');
});