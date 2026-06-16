/**
 * Bosch AIGC API key resolution.
 *
 * Production deployments typically have a single Bosch AIGC key shared by
 * embedding / reranker / LLM clients. We expose one primary env var
 * (`BOSCH_AIGC_API_KEY`) plus three per-client overrides that take priority:
 *
 *   - EMBEDDING_API_KEY
 *   - RERANKER_API_KEY
 *   - LLM_API_KEY
 *
 * Resolution order (highest priority first):
 *   1. Per-client env var (if non-empty)
 *   2. Unified BOSCH_AIGC_API_KEY (if non-empty)
 *   3. undefined (caller decides what to do)
 *
 * Empty strings are treated as "not configured" so an empty value in a
 * .env file does not silently shadow the unified key.
 *
 * Imported by env.ts during schema parsing. The three per-client env vars
 * stay defined as separate z.string() fields so any code reading
 * `env.EMBEDDING_API_KEY` directly keeps working — internally they default
 * to the unified key value.
 */

export type BoschAigcClient = 'embedding' | 'reranker' | 'llm';

const UNIFIED_KEY = 'BOSCH_AIGC_API_KEY';
const CLIENT_KEYS: Record<BoschAigcClient, string> = {
  embedding: 'EMBEDDING_API_KEY',
  reranker: 'RERANKER_API_KEY',
  llm: 'LLM_API_KEY',
};

function readEnv(name: string): string | undefined {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Resolve the Bosch AIGC key for a specific client.
 * Pass no argument to get the unified key alone (or undefined if nothing set).
 */
export function resolveBoschAigcApiKey(client?: BoschAigcClient): string | undefined {
  if (client) {
    const perClient = readEnv(CLIENT_KEYS[client]);
    if (perClient) return perClient;
  }
  return readEnv(UNIFIED_KEY);
}

/**
 * Resolve all three keys. Returns the value the env should use for each
 * client, applying the unified key as fallback. Useful for env.ts to set
 * defaults on the three per-client z.string() fields without forcing
 * callers to know about the unified key.
 */
export function resolveAllBoschAigcKeys(): {
  embedding: string | undefined;
  reranker: string | undefined;
  llm: string | undefined;
} {
  return {
    embedding: resolveBoschAigcApiKey('embedding'),
    reranker: resolveBoschAigcApiKey('reranker'),
    llm: resolveBoschAigcApiKey('llm'),
  };
}
