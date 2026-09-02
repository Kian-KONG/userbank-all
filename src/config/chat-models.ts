import { env } from './env.js';

export const DEFAULT_CHAT_MODEL = 'gemini-3.7-flash';

export const CHAT_MODELS = [
  'gemini-3.7-flash',
  'gemini-3.5-flash-lite',
  'deepseek-v4-pro',
  'deepseek-v4-flash',
  'qwen3.8-max',
  'glm-5.3',
  'kimi-k3',
  'gpt-5.6-sol',
  'gpt-5.6-terra',
  'gpt-5.6-luna',
] as const;

export type ChatModelId = (typeof CHAT_MODELS)[number];

export function isValidChatModel(model: string): model is ChatModelId {
  return (CHAT_MODELS as readonly string[]).includes(model);
}

export function resolveChatModel(requested?: string): string {
  if (requested && isValidChatModel(requested)) {
    return requested;
  }
  return env.LLM_MODEL || DEFAULT_CHAT_MODEL;
}
