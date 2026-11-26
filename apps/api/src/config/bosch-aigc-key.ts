/**
 * Bosch AIGC API key resolution.
 *
 * Production typically uses one Bosch AIGC key for the LLM client.
 * `LLM_API_KEY` overrides `BOSCH_AIGC_API_KEY` when set.
 *
 * Empty strings are treated as "not configured".
 */

export type BoschAigcClient = 'llm';

const UNIFIED_KEY = 'BOSCH_AIGC_API_KEY';
const CLIENT_KEYS: Record<BoschAigcClient, string> = {
  llm: 'LLM_API_KEY',
};

function readEnv(name: string): string | undefined {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function resolveBoschAigcApiKey(client?: BoschAigcClient): string | undefined {
  if (client) {
    const perClient = readEnv(CLIENT_KEYS[client]);
    if (perClient) return perClient;
  }
  return readEnv(UNIFIED_KEY);
}

export function resolveAllBoschAigcKeys(): {
  llm: string | undefined;
} {
  return {
    llm: resolveBoschAigcApiKey('llm'),
  };
}
