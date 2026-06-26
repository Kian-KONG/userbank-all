import { env } from './env.js';

export const DEFAULT_CHAT_MODEL = 'gemini-3.5-flash';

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

export function isValidChatModel(model: string): model is ChatModelId {
  return (CHAT_MODELS as readonly string[]).includes(model);
}

export function resolveChatModel(requested?: string): string {
  if (requested && isValidChatModel(requested)) {
    return requested;
  }
  return env.LLM_MODEL || DEFAULT_CHAT_MODEL;
}
