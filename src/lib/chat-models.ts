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

export function isAllowedChatModel(model: string, allowedModels: readonly string[]): model is ChatModelId {
  return allowedModels.includes(model) && CHAT_MODELS.includes(model as ChatModelId);
}
