export const DEFAULT_CHAT_MODEL = 'deepseek-v4-pro';

export const CHAT_MODELS = [
  'deepseek-v4-pro',
  'qwen3.7-max',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'glm-5.2',
  'kimi-k2.6',
  'gpt-5.5',
] as const;

export type ChatModelId = (typeof CHAT_MODELS)[number];

const STORAGE_KEY = 'chatModelByOrg';

function readStorageMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {};
  } catch {
    return {};
  }
}

export function readPersistedChatModel(orgId: string | null | undefined): ChatModelId {
  if (!orgId) return DEFAULT_CHAT_MODEL;
  const stored = readStorageMap()[orgId];
  return CHAT_MODELS.includes(stored as ChatModelId)
    ? (stored as ChatModelId)
    : DEFAULT_CHAT_MODEL;
}

export function persistChatModel(orgId: string, model: ChatModelId): void {
  const map = readStorageMap();
  map[orgId] = model;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
}

export function isAllowedChatModel(model: string, allowedModels: readonly string[]): model is ChatModelId {
  return allowedModels.includes(model) && CHAT_MODELS.includes(model as ChatModelId);
}
