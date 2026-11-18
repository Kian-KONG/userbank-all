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
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, ChatModelLabConfig>;
  } catch {
    return {};
  }
}

/**
 * The lab config embeds an API key, so it lives in sessionStorage (cleared when
 * the tab closes) instead of localStorage. Migrate any legacy localStorage copy
 * once, then delete it so the key no longer persists across sessions.
 */
function migrateLegacyLabStorage(): void {
  try {
    const legacy = localStorage.getItem(STORAGE_KEY);
    if (legacy === null) return;
    localStorage.removeItem(STORAGE_KEY);
    if (sessionStorage.getItem(STORAGE_KEY) === null) {
      sessionStorage.setItem(STORAGE_KEY, legacy);
    }
  } catch {
    // Storage unavailable (private mode / quota): nothing to migrate.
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
    // Legacy per-org model map: consume once, then drop it from localStorage.
    localStorage.removeItem('chatModelByOrg');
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
  migrateLegacyLabStorage();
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
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function clearChatModelLabConfig(orgId: string): void {
  const map = readStorageMap();
  delete map[orgId];
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

/** Drop every org's lab config (including any legacy copy) on logout. */
export function clearAllChatModelLabConfigs(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('chatModelByOrg');
  } catch {
    // Storage unavailable: nothing to clear.
  }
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
