import { z } from 'zod';
import dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import { resolveAllBoschAigcKeys } from './bosch-aigc-key.js';

dotenv.config();

function loadSecretFromFile(key: string): void {
  const filePath = process.env[`${key}_FILE`];
  if (!filePath) return;

  try {
    const value = readFileSync(filePath, 'utf8').trim();
    if (!value) {
      throw new Error('secret file is empty');
    }
    process.env[key] = value;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Invalid secret file for ${key}: ${filePath} (${message})`);
    process.exit(1);
  }
}

[
  'LLM_API_KEY',
  'BOSCH_AIGC_API_KEY',
  'EXA_API_KEY',
  'TAVILY_API_KEY',
  'DEEPSEEK_API_KEY',
  'OSS_ACCESS_KEY_SECRET',
  'OSS_SECURITY_TOKEN',
  'RAG_INTERNAL_SECRET',
  'SURVEY_IMPORT_SECRET',
  'DEV_AUTH_SECRET',
  'SMTP_PASSWORD',
  'BETTER_AUTH_SECRET',
  'AUTH_BOOTSTRAP_PASSWORD',
  'LOGTO_APP_SECRET',
  'LOGTO_M2M_APP_SECRET',
].forEach(loadSecretFromFile);

// Pre-load Bosch AIGC key resolution so LLM_API_KEY can default to the unified key.
const boschAigcKeys = resolveAllBoschAigcKeys();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),

  DATABASE_URL: z.string().default('postgresql://postgres:postgres@localhost:5432/rag_backend'),
  DATABASE_SSL: z.string().default('').transform(v => v ? v === 'true' || v === '1' || v === 'yes' : undefined),
  DATABASE_POOL_MAX: z.coerce.number().default(20),

  // Bosch AIGC: LLM uses BOSCH_AIGC_API_KEY unless LLM_API_KEY overrides it.
  LLM_API_URL: z.string().default('https://aigc.bosch.com.cn/llmservice/api/v1/chat/completions'),
  LLM_API_KEY: z.string().default(boschAigcKeys.llm ?? ''),
  LLM_MODEL: z.string().default('gemini-4-hydrogen'),
  /**
   * Bosch AIGC buffers Gemini responses: the first content byte can arrive
   * only after the full answer is generated. Keep this well above a normal
   * first-token interval or long answers abort before any text arrives.
   */
  LLM_FIRST_TOKEN_TIMEOUT_MS: z.coerce.number().int().positive().default(180_000),
  LLM_STREAM_TIMEOUT_MS: z.coerce.number().int().positive().default(240_000),
  /** Bosch image SKU for auto-generated persona portraits. Qwen is ~4s vs Gemini ~26s. */
  IMAGE_GEN_MODEL: z.string().default('qwen-image-3.0'),
  /** Empty = derive `/images/generations` from LLM_API_URL. */
  IMAGE_API_URL: z.string().default(''),

  /**
   * Kept for survey bundle validation / optional hybrid migration soft-skip only.
   * Chat no longer calls an embedding API from this service.
   */
  EMBEDDING_MODEL: z.string().default('qwen3-embedding:0.6b'),
  VECTOR_STORE_DIMENSION: z.coerce.number().default(1024),

  /** Empty = RAG disabled (chat is LLM-only). Set to userbank-rag base URL to enable retrieve. */
  RAG_SERVICE_URL: z.string().default(''),
  RAG_INTERNAL_SECRET: z.string().default(''),
  /** Rewrite follow-ups into a standalone retrieve query before calling userbank-rag. */
  RAG_QUERY_REWRITE_ENABLED: z.string().default('true').transform((v) => v === 'true' || v === '1' || v === 'yes'),
  /** Extra retrieve paraphrases; default off. Requires rewrite to produce paraphrases. */
  RAG_MULTI_QUERY_ENABLED: z.string().default('false').transform((v) => v === 'true' || v === '1' || v === 'yes'),
  RAG_MULTI_QUERY_COUNT: z.coerce.number().int().min(2).max(5).default(3),
  /** Shared secret for local/SSH pre-embedded vector import (`x-survey-import-secret`). */
  SURVEY_IMPORT_SECRET: z.string().default(''),
  /** When false (default), HTTP knowledge upload is disabled; SSH → userbank-rag instead. */
  KNOWLEDGE_UPLOAD_ENABLED: z.string().default('').transform((v) => v === 'true' || v === '1' || v === 'yes'),

  /** Max pages for persona document parsing. */
  MAX_IMAGE_DOCUMENT_PAGES: z.coerce.number().int().min(1).max(500).default(255),

  MULTIPART_MAX_MB: z.coerce.number().default(50),

  CORS_ORIGIN: z.string().default('*'),

  // Optional one-time migration aid: assigns legacy rows without group_id to a chosen org.
  LEGACY_DEFAULT_GROUP_ID: z.string().default(''),

  BETTER_AUTH_SECRET: z.string().default('userbank-local-dev-secret-change-me!!'),
  BETTER_AUTH_URL: z.string().default('http://localhost:3000'),
  AUTH_SIGNUP_ENABLED: z.string().default('').transform((v) => v === 'true' || v === '1' || v === 'yes'),
  AUTH_EMAIL_DOMAIN_ALLOWLIST: z.string().default('bosch.com,de.bosch.com,cn.bosch.com,bosch-hcgroup.com'),
  AUTH_EMAIL_ALLOWLIST: z.string().default(''),
  AUTH_EMAIL_ORG_MAP: z.string().default(''),
  AUTH_BOOTSTRAP_EMAIL: z.string().default(''),
  AUTH_BOOTSTRAP_PASSWORD: z.string().default(''),
  AUTH_BOOTSTRAP_ORG_ID: z.string().default(''),
  AUTH_BOOTSTRAP_USER_ID: z.string().default(''),

  LOGTO_ENDPOINT: z.string().default('http://localhost:3001'),
  LOGTO_APP_ID: z.string().default(''),
  LOGTO_APP_SECRET: z.string().default(''),
  /** Internal Logto Management API base (OSS core, default port 3001). */
  LOGTO_MANAGEMENT_ENDPOINT: z.string().default('http://logto:3001'),
  /** Built-in OSS Management API resource indicator. */
  LOGTO_MANAGEMENT_RESOURCE: z.string().default('https://default.logto.app/api'),
  LOGTO_M2M_APP_ID: z.string().default(''),
  LOGTO_M2M_APP_SECRET: z.string().default(''),
  // Comma-separated Logto user `sub` ids allowed to reset org member passwords.
  LOGTO_PASSWORD_ADMIN_USER_IDS: z.string().default(''),
  LOGTO_ISSUER: z.string().optional(),
  LOGTO_AUDIENCE: z.string().optional(),
  LOGTO_JWKS_TIMEOUT_MS: z.coerce.number().default(10_000),
  // Local-only auth bypass (never enable in production).
  DEV_AUTH_ENABLED: z.string().default('').transform((v) => v === 'true' || v === '1' || v === 'yes'),
  DEV_AUTH_SECRET: z.string().default('dev-only-change-me'),
  DEV_AUTH_DEFAULT_ORG_ID: z.string().default('local-dev'),
  DEV_AUTH_DEFAULT_EMAIL: z.string().default('dev@localhost'),
  /** Stable subject for local dev logins when the client does not send one. */
  DEV_AUTH_DEFAULT_SUB: z.string().default('dev-local-user'),
  // Reserved: comma-separated org ids that receive accessMode=all (platform / super-org BU).
  LOGTO_SUPER_ORG_IDS: z.string().default(''),
  // Comma-separated Logto organization ids pre-seeded on startup.
  LOGTO_SEED_ORG_IDS: z.string().default(''),
  // Path to seed manifest relative to process.cwd(), e.g. seed/manifest.json
  LOGTO_SEED_MANIFEST_PATH: z.string().default('seed/manifest.json'),
  // Fallback pack when an org is not listed in manifest/env overrides.
  LOGTO_SEED_DEFAULT_PACK: z.string().default('default'),
  // Env overrides for org→pack mapping: org-a:bu-consumer,org-b:bu-enterprise
  LOGTO_SEED_ORG_PACKS: z.string().default(''),
  // Comma-separated Logto user `sub` ids allowed to use the chat model lab UI.
  LOGTO_CHAT_MODEL_LAB_USER_IDS: z.string().default(''),
  // Comma-separated Logto user `sub` ids allowed to upload/manage org knowledge (global override).
  LOGTO_KNOWLEDGE_WRITER_USER_IDS: z.string().default('prian6in9pnr,8kwovp00wuwu'),
  // Deprecated: org-level Model Lab allowlist (ignored for access; use LOGTO_CHAT_MODEL_LAB_USER_IDS).
  LOGTO_CHAT_MODEL_TEST_ORG_IDS: z.string().default(''),
  // Deprecated alias for LOGTO_CHAT_MODEL_TEST_ORG_IDS.
  LOGTO_CHAT_MODEL_SWITCH_ORG_IDS: z.string().default(''),

  /** When true, chat may call web_search after RAG/survey retrieve. Default on. */
  AGENT_TOOLS_ENABLED: z.string().default('true').transform((v) => v === 'true' || v === '1' || v === 'yes'),
  AGENT_MAX_TOOL_ITERS: z.coerce.number().int().min(1).max(8).default(3),
  AGENT_MAX_WEB_SEARCHES: z.coerce.number().int().min(1).max(8).default(2),
  EXA_API_KEY: z.string().default(''),
  EXA_API_URL: z.string().default('https://api.exa.ai/search'),
  /** @deprecated Use SEARCH_HTTPS_PROXY. */
  EXA_HTTPS_PROXY: z.string().default(''),
  TAVILY_API_KEY: z.string().default(''),
  TAVILY_API_URL: z.string().default('https://api.tavily.com/search'),
  /** DeepSeek in-house Search API — default first-choice chat web_search backend. */
  DEEPSEEK_API_KEY: z.string().default(''),
  DEEPSEEK_SEARCH_API_URL: z.string().default('https://api.deepseek.com/v1/tools/search'),
  /** HK CONNECT proxy for Tavily + Exa. DeepSeek is CN-hosted and goes direct. */
  SEARCH_HTTPS_PROXY: z.string().default('http://10.66.0.1:3128'),
  /** Unused by chat; HK SearXNG (Bing) may still be running. */
  SEARXNG_URL: z.string().default('http://10.66.0.1:8888'),
  /** HK DuckDuckGo HTML sidecar — last-resort chat web_search. */
  DDG_HTML_URL: z.string().default('http://10.66.0.1:8889'),

  OSS_REGION: z.string().optional(),
  OSS_BUCKET: z.string().optional(),
  OSS_ACCESS_KEY_ID: z.string().optional(),
  OSS_ACCESS_KEY_SECRET: z.string().optional(),
  /** Required when OSS_ACCESS_KEY_ID is an STS temporary id (starts with STS.). */
  OSS_SECURITY_TOKEN: z.string().optional(),
  OSS_ENDPOINT: z.string().optional(),
  OSS_AVATAR_PATH_PREFIX: z.string().default('avatars/'),

  // File storage backend for avatars: 'local' (default) or 'oss'
  AVATAR_STORAGE: z.enum(['local', 'oss']).default('local'),

  // Public app URL for links in outbound emails (defaults to first CORS origin).
  APP_PUBLIC_URL: z.string().default(''),

  // SMTP (Alibaba Cloud Direct Mail or any compatible provider).
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().default(465),
  SMTP_SECURE: z.string().default('true').transform((v) => v === 'true' || v === '1' || v === 'yes'),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  CONTACT_FROM_EMAIL: z.string().default(''),
  CONTACT_BMC_UX_TO_EMAIL: z.string().default('Kian.KONG@cn.bosch.com'),
  CONTACT_FEEDBACK_TO_EMAIL: z.string().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.data.DEV_AUTH_ENABLED && parsed.data.NODE_ENV === 'production') {
  console.error('Invalid environment: DEV_AUTH_ENABLED cannot be enabled when NODE_ENV=production');
  process.exit(1);
}

if (parsed.data.DEV_AUTH_ENABLED && parsed.data.DEV_AUTH_SECRET === 'dev-only-change-me') {
  console.warn(
    '[dev-auth] DEV_AUTH_SECRET is still the default value — fine for local use, but change it if multiple developers share a network',
  );
}

if (parsed.data.BETTER_AUTH_SECRET.length < 32) {
  console.error('Invalid environment: BETTER_AUTH_SECRET must be at least 32 characters');
  process.exit(1);
}

if (parsed.data.NODE_ENV === 'production' && parsed.data.BETTER_AUTH_SECRET === 'userbank-local-dev-secret-change-me!!') {
  console.error('Invalid environment: BETTER_AUTH_SECRET is still the local default — set a unique secret in production');
  process.exit(1);
}

if (parsed.data.DEV_AUTH_ENABLED && !parsed.data.AUTH_BOOTSTRAP_PASSWORD.trim()) {
  parsed.data.AUTH_BOOTSTRAP_PASSWORD = 'dev-password-change-me';
  parsed.data.AUTH_BOOTSTRAP_EMAIL = parsed.data.AUTH_BOOTSTRAP_EMAIL.trim() || parsed.data.DEV_AUTH_DEFAULT_EMAIL;
  parsed.data.AUTH_BOOTSTRAP_ORG_ID = parsed.data.AUTH_BOOTSTRAP_ORG_ID.trim() || parsed.data.DEV_AUTH_DEFAULT_ORG_ID;
  parsed.data.AUTH_BOOTSTRAP_USER_ID = parsed.data.AUTH_BOOTSTRAP_USER_ID.trim() || parsed.data.DEV_AUTH_DEFAULT_SUB;
  console.warn('[auth] DEV_AUTH_ENABLED: bootstrapping local email/password user (Logto is not used)');
}

export const env = parsed.data;
export type Env = z.infer<typeof envSchema>;
