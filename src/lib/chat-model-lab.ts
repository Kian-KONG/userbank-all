import {
  CHAT_MODELS,
  DEFAULT_CHAT_MODEL,
  canonicalizeChatModel,
  type ChatModelId,
} from '@/lib/chat-models';

export interface ChatModelLabConfig {
  model: ChatModelId;
  apiUrl: string;
  apiKey: string;
}

const STORAGE_KEY = 'chatModelLabByOrg';

function readStorageMap(): Record<string, ChatModelLabConfig> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, ChatModelLabConfig>;
  } catch {
    return {};
  }
}

export function createDefaultLabConfig(defaultApiUrl = ''): ChatModelLabConfig {
  return {
    model: DEFAULT_CHAT_MODEL,
    apiUrl: defaultApiUrl,
    apiKey: '',
  };
}

function normalizeLabConfig(
  stored: Partial<ChatModelLabConfig> | undefined,
  defaultApiUrl: string,
): ChatModelLabConfig {
  const fallback = createDefaultLabConfig(defaultApiUrl);
  if (!stored) return fallback;
  return {
    model: (() => {
      const model = stored.model ? canonicalizeChatModel(stored.model) : '';
      return CHAT_MODELS.includes(model as ChatModelId)
        ? (model as ChatModelId)
        : fallback.model;
    })(),
    apiUrl: typeof stored.apiUrl === 'string' ? stored.apiUrl : fallback.apiUrl,
    apiKey: typeof stored.apiKey === 'string' ? stored.apiKey : '',
  };
}

function readLegacyModel(orgId: string): ChatModelId | null {
  try {
    const raw = localStorage.getItem('chatModelByOrg');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const model = canonicalizeChatModel((parsed as Record<string, string>)[orgId] ?? '');
    return CHAT_MODELS.includes(model as ChatModelId) ? (model as ChatModelId) : null;
  } catch {
    return null;
  }
}

export function readChatModelLabConfig(
  orgId: string | null | undefined,
  defaultApiUrl = '',
): ChatModelLabConfig | null {
  if (!orgId) return null;
  const stored = readStorageMap()[orgId];
  if (!stored) {
    const legacyModel = readLegacyModel(orgId);
    if (!legacyModel) return null;
    return { model: legacyModel, apiUrl: defaultApiUrl, apiKey: '' };
  }
  return normalizeLabConfig(stored, defaultApiUrl);
}

export function readChatModelLabConfigOrDefault(
  orgId: string | null | undefined,
  defaultApiUrl = '',
): ChatModelLabConfig {
  return readChatModelLabConfig(orgId, defaultApiUrl)
    ?? createDefaultLabConfig(defaultApiUrl);
}

export function persistChatModelLabConfig(orgId: string, config: ChatModelLabConfig): void {
  const map = readStorageMap();
  map[orgId] = {
    model: config.model,
    apiUrl: config.apiUrl.trim(),
    apiKey: config.apiKey,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function clearChatModelLabConfig(orgId: string): void {
  const map = readStorageMap();
  delete map[orgId];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function buildChatLlmPayload(
  orgId: string | null | undefined,
  defaultApiUrl = '',
):
  | { model: ChatModelId; llmApiUrl?: string; llmApiKey?: string }
  | undefined {
  const config = readChatModelLabConfig(orgId, defaultApiUrl);
  if (!config) return undefined;
  return {
    model: config.model,
    ...(config.apiUrl.trim() ? { llmApiUrl: config.apiUrl.trim() } : {}),
    ...(config.apiKey.trim() ? { llmApiKey: config.apiKey.trim() } : {}),
  };
}
