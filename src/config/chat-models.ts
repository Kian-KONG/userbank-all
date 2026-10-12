import { env } from './env.js';

export const DEFAULT_CHAT_MODEL = 'gemini-3.7-flash';

export const CHAT_MODELS = [
  'gemini-3.7-flash',
  'gemini-3.5-flash-lite',
  'deepseek-v4-pro',
  'deepseek-v4-flash',
  'qwen3.8-flash',
  'qwen3.8-max',
  'glm-5.3',
  'glm-5.3-flash',
  'kimi-k3',
  'gpt-6-sol',
  'gpt-6-astra',
  'gpt-6-luna',
] as const;

export type ChatModelId = (typeof CHAT_MODELS)[number];

export function isValidChatModel(model: string): model is ChatModelId {
  return (CHAT_MODELS as readonly string[]).includes(model);
}

const CHAT_MODEL_ALIASES: Record<string, ChatModelId> = {
  'qwen3.7-flash': 'qwen3.8-flash',
  'gpt-5.6-sol': 'gpt-6-sol',
  'gpt-5.6-terra': 'gpt-6-astra',
  'gpt-5.6-luna': 'gpt-6-luna',
};

export function canonicalizeChatModel(model: string): string {
  return CHAT_MODEL_ALIASES[model] ?? model;
}

export function resolveChatModel(requested?: string): string {
  const model = requested ? canonicalizeChatModel(requested) : requested;
  if (model && isValidChatModel(model)) {
    return model;
  }
  return env.LLM_MODEL || DEFAULT_CHAT_MODEL;
}
