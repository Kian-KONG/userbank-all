import 'dotenv/config';

export const DEFAULT_EMBEDDING_API_URL = 'https://aigc.bosch.com.cn/llmservice/api/v2/embeddings';
export const DEFAULT_RERANKER_API_URL = 'https://aigc.bosch.com.cn/llmservice/api/v1/rerank';
export const DEFAULT_LLM_API_URL = 'https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions';

export interface RagConfig {
  host: string;
  port: number;
  version: string;
  ragInternalSecret: string;
  qdrantUrl: string;
  qdrantTimeoutMs: number;
  qdrantCollectionPrefix: string;
  vectorDimension: number;
  embeddingApiUrl: string;
  embeddingApiKey: string;
  embeddingModel: string;
  embedInstruction: string;
  embedMaxBatchSize: number;
  embedContextTokens: number;
  rerankerApiUrl: string;
  rerankerApiKey: string;
  rerankerModel: string;
  llmApiUrl: string;
  llmApiKey: string;
  llmModel: string;
  llmSqlModel: string;
  visionModel: string;
  visionRequestTimeoutMs: number;
  tablesDir: string;
  tableQueryTimeoutMs: number;
  tableQueryLimit: number;
  searchTopK: number;
  searchRerankEnabled: boolean;
  searchRerankTopK: number;
  searchScoreThreshold: number;
  searchRerankScoreThreshold: number;
}

export type Environment = Record<string, string | undefined>;

function envText(env: Environment, name: string, fallback = ''): string {
  return env[name]?.trim() || fallback;
}

function envInt(env: Environment, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) throw new Error(`${name} must be an integer`);
  return value;
}

function envFloat(env: Environment, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) throw new Error(`${name} must be a number`);
  return value;
}

function envBoolean(env: Environment, name: string, fallback: boolean): boolean {
  const raw = env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  if (['1', 'true', 'yes', 'on'].includes(raw)) return true;
  if (['0', 'false', 'no', 'off'].includes(raw)) return false;
  throw new Error(`${name} must be a boolean`);
}

export function loadConfig(env: Environment = process.env): RagConfig {
  return {
    host: envText(env, 'HOST', '0.0.0.0'),
    port: envInt(env, 'PORT', 8760),
    version: '1.0.0',
    ragInternalSecret: envText(env, 'RAG_INTERNAL_SECRET'),
    qdrantUrl: envText(env, 'QDRANT_URL', 'http://127.0.0.1:6333'),
    qdrantTimeoutMs: Math.max(1, envInt(env, 'QDRANT_TIMEOUT', 30)) * 1000,
    qdrantCollectionPrefix: envText(env, 'QDRANT_COLLECTION_PREFIX', 'knowledge'),
    vectorDimension: envInt(env, 'VECTOR_DIMENSION', 1024),
    embeddingApiUrl: envText(env, 'EMBEDDING_API_URL', DEFAULT_EMBEDDING_API_URL),
    embeddingApiKey: envText(env, 'EMBEDDING_API_KEY', envText(env, 'BOSCH_AIGC_API_KEY')),
    embeddingModel: envText(env, 'EMBEDDING_MODEL', 'qwen3.7-text-embedding'),
    embedInstruction: envText(
      env,
      'QWEN3_EMBED_INSTRUCTION',
      'Given a web search query, retrieve relevant passages that answer the query',
    ),
    embedMaxBatchSize: Math.max(1, envInt(env, 'EMBED_MAX_BATCH_SIZE', 16)),
    embedContextTokens: Math.max(256, envInt(env, 'EMBED_N_CTX', 8192)),
    rerankerApiUrl: envText(env, 'RERANKER_API_URL', DEFAULT_RERANKER_API_URL),
    rerankerApiKey: envText(env, 'RERANKER_API_KEY', envText(env, 'BOSCH_AIGC_API_KEY')),
    rerankerModel: envText(env, 'RERANKER_MODEL', 'qwen3.7-rerank'),
    llmApiUrl: envText(env, 'LLM_API_URL', DEFAULT_LLM_API_URL),
    llmApiKey: envText(env, 'LLM_API_KEY', envText(env, 'BOSCH_AIGC_API_KEY')),
    llmModel: envText(env, 'LLM_MODEL', 'gemini-4-argon'),
    llmSqlModel: envText(env, 'LLM_SQL_MODEL', 'gemini-4-argon'),
    visionModel: envText(
      env,
      'VISION_MODEL',
      envText(env, 'QWEN_VISION_MODEL', 'gemini-4-argon'),
    ),
    visionRequestTimeoutMs: Math.max(30_000, envInt(env, 'VISION_REQUEST_TIMEOUT_MS', 300_000)),
    tablesDir: envText(env, 'TABLES_DIR', './data/tables'),
    tableQueryTimeoutMs: Math.max(1_000, envInt(env, 'TABLE_QUERY_TIMEOUT_MS', 15_000)),
    tableQueryLimit: Math.max(1, envInt(env, 'TABLE_QUERY_LIMIT', 50)),
    searchTopK: Math.max(1, envInt(env, 'SEARCH_TOP_K', 10)),
    searchRerankEnabled: envBoolean(env, 'SEARCH_RERANK_ENABLED', true),
    searchRerankTopK: Math.max(1, envInt(env, 'SEARCH_RERANK_TOP_K', 5)),
    searchScoreThreshold: envFloat(env, 'SEARCH_SCORE_THRESHOLD', 0.3),
    searchRerankScoreThreshold: envFloat(env, 'SEARCH_RERANK_SCORE_THRESHOLD', 0.3),
  };
}

export function resolveRerankApiKey(config: RagConfig): string {
  return config.rerankerApiKey || config.llmApiKey || config.embeddingApiKey;
}
