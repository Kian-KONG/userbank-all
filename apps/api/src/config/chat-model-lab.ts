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

/**
 * Reject loopback / private-network targets so a lab user cannot point the
 * chat backend at internal services (SSRF). WHATWG URL parsing normalizes
 * odd IPv4 encodings (integer / hex / octal) to dotted decimal, so checking
 * `parsed.hostname` covers those bypasses too.
 */
function isPrivateOrLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;

  if (host.includes(':')) {
    // IPv6: loopback, unspecified, unique-local (fc00::/7), link-local (fe80::/10).
    if (host === '::' || host === '::1') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(host)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(host)) return true;
    const mapped = host.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
    if (mapped) return isPrivateIpv4(mapped[1]);
    // URL parsing re-serializes mapped addresses as hex, e.g. ::ffff:7f00:1.
    const mappedHex = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const high = parseInt(mappedHex[1], 16);
      const low = parseInt(mappedHex[2], 16);
      return isPrivateIpv4(`${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`);
    }
    return false;
  }

  return isPrivateIpv4(host);
}

function isPrivateIpv4(host: string): boolean {
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  return false;
}

export function isValidCustomLlmApiUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    return !isPrivateOrLoopbackHostname(parsed.hostname);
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

  // A custom endpoint must bring its own key: never forward the shared
  // production LLM_API_KEY to a user-controlled URL.
  if (requestedUrl && !requestedKey) {
    return {
      ok: false,
      status: 400,
      error: 'A custom LLM API URL requires a custom API key. Please provide llmApiKey in the chat model lab.',
    };
  }

  return {
    ok: true,
    config: {
      model: resolveChatModel(requestedModel),
      apiUrl: requestedUrl || env.LLM_API_URL,
      apiKey: requestedUrl ? requestedKey : (requestedKey || env.LLM_API_KEY),
    },
  };
}
