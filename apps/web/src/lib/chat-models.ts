export const DEFAULT_CHAT_MODEL = 'gemini-4-hydrogen';

export const CHAT_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-3.7-flash',
  'gemini-3.5-flash-lite',
  'deepseek-v4-pro',
  'deepseek-v4.1-flash',
  'qwen3.8-flash',
  'qwen3.8-max',
  'kimi-k3.1-pro',
  'gpt-6-sol',
  'gpt-6-astra',
  'gpt-6-luna',
] as const;

export type ChatModelId = (typeof CHAT_MODELS)[number];

export const CHAT_MODEL_LABELS: Record<ChatModelId, string> = {
  'gemini-4-hydrogen': 'Gemini 4 Hydrogen',
  'gemini-4-neon': 'Gemini 4 Neon',
  'gemini-3.7-flash': 'Gemini 3.7 Flash',
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash Lite',
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
  'deepseek-v4.1-flash': 'DeepSeek V4.1 Flash',
  'qwen3.8-flash': 'Qwen 3.8 Flash',
  'qwen3.8-max': 'Qwen 3.8 Max',
  'kimi-k3.1-pro': 'Kimi K3.1 Pro',
  'gpt-6-sol': 'GPT-6 Sol',
  'gpt-6-astra': 'GPT-6 Astra',
  'gpt-6-luna': 'GPT-6 Luna',
};

const COMPOSER_MODEL_KEY = 'chatComposerModelByOrg';

export function isAllowedChatModel(model: string, allowedModels: readonly string[]): model is ChatModelId {
  return allowedModels.includes(model) && CHAT_MODELS.includes(model as ChatModelId);
}

export function isChatModelId(model: string): model is ChatModelId {
  return CHAT_MODELS.includes(model as ChatModelId);
}

export function canonicalizeChatModel(model: string): string {
  return model;
}

export function chatModelLabel(model: string): string {
  if (isChatModelId(model)) return CHAT_MODEL_LABELS[model];
  return model;
}

function readComposerMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(COMPOSER_MODEL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

export function readComposerChatModel(orgId: string | null | undefined): ChatModelId {
  if (!orgId) return DEFAULT_CHAT_MODEL;
  const stored = readComposerMap()[orgId];
  if (!stored) return DEFAULT_CHAT_MODEL;
  const canonical = canonicalizeChatModel(stored);
  return isChatModelId(canonical) ? canonical : DEFAULT_CHAT_MODEL;
}

export function allowedChatModelIds(allowedModels: readonly string[]): ChatModelId[] {
  return allowedModels.filter(isChatModelId);
}

export function resolveComposerChatModel(
  orgId: string | null | undefined,
  allowedModels: readonly string[] = [],
): ChatModelId {
  const stored = readComposerChatModel(orgId);
  if (allowedModels.length === 0) {
    return stored;
  }
  if (isAllowedChatModel(stored, allowedModels)) {
    return stored;
  }
  return allowedChatModelIds(allowedModels)[0] ?? DEFAULT_CHAT_MODEL;
}

export function persistComposerChatModel(orgId: string, model: ChatModelId): void {
  const map = readComposerMap();
  map[orgId] = model;
  localStorage.setItem(COMPOSER_MODEL_KEY, JSON.stringify(map));
}

/** Drop every org's composer model choice on logout. */
export function clearComposerChatModels(): void {
  try {
    localStorage.removeItem(COMPOSER_MODEL_KEY);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}
