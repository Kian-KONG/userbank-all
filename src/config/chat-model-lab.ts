import { env } from './env.js';
import { canonicalizeChatModel, isValidChatModel, resolveChatModel } from './chat-models.js';

export interface ResolvedChatLlmConfig {
  model: string;
  apiUrl: string;
  apiKey: string;
}

export type ChatLlmResolveResult =
  | { ok: true; config: ResolvedChatLlmConfig }
  | { ok: false; status: number; error: string };

export function isValidCustomLlmApiUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function resolveChatLlmRequest(
  body: Record<string, unknown>,
  canAccessLab: boolean,
): ChatLlmResolveResult {
  const requestedModel = typeof body.model === 'string'
    ? canonicalizeChatModel(body.model.trim())
    : undefined;
  const requestedUrl = typeof body.llmApiUrl === 'string' ? body.llmApiUrl.trim() : '';
  const requestedKey = typeof body.llmApiKey === 'string' ? body.llmApiKey.trim() : '';
  const hasCustomEndpoint = Boolean(requestedUrl || requestedKey);

  if (requestedModel && !isValidChatModel(requestedModel)) {
    return { ok: false, status: 400, error: 'Invalid chat model' };
  }

  if (!canAccessLab) {
    if (hasCustomEndpoint) {
      return {
        ok: false,
        status: 403,
        error: 'Chat model lab is not enabled for this organization',
      };
    }
    return {
      ok: true,
      config: {
        model: resolveChatModel(requestedModel),
        apiUrl: env.LLM_API_URL,
        apiKey: env.LLM_API_KEY,
      },
    };
  }

  if (requestedUrl && !isValidCustomLlmApiUrl(requestedUrl)) {
    return { ok: false, status: 400, error: 'Invalid LLM API URL' };
  }

  return {
    ok: true,
    config: {
      model: resolveChatModel(requestedModel),
      apiUrl: requestedUrl || env.LLM_API_URL,
      apiKey: requestedKey || env.LLM_API_KEY,
    },
  };
}
