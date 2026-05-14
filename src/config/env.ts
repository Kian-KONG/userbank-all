import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('0.0.0.0'),

  REDIS_URL: z.string().default('redis://localhost:6379'),

  DATABASE_URL: z.string().default('./data/rag.db'),

  MINERU_API_URL: z.string().optional(),
  MINERU_API_KEY: z.string().optional(),
  MINERU_MODE: z.enum(['auto', 'agent', 'precision', 'local']).default('auto'),
  MINERU_LOCAL_URL: z.string().default('http://mineru:8000'),

  EMBEDDING_API_URL: z.string().default('https://api.siliconflow.cn/v1/embeddings'),
  EMBEDDING_API_KEY: z.string(),
  EMBEDDING_MODEL: z.string().default('BAAI/bge-m3'),

  RERANKER_API_URL: z.string().default('https://api.siliconflow.cn/v1/rerank'),
  RERANKER_API_KEY: z.string(),
  RERANKER_MODEL: z.string().default('BAAI/bge-reranker-v2-m3'),

  LLM_API_URL: z.string(),
  LLM_API_KEY: z.string(),
  LLM_MODEL: z.string().default('deepseek-chat'),

  VECTOR_STORE_API_URL: z.string(),
  VECTOR_STORE_API_KEY: z.string(),
  VECTOR_STORE_DIMENSION: z.coerce.number().default(1024),

  CORS_ORIGIN: z.string().default('*'),

  MINIO_ENDPOINT: z.string().optional(),
  MINIO_PORT: z.coerce.number().default(9000),
  MINIO_USE_SSL: z.preprocess(val => val === 'true' || val === true, z.boolean()).default(false),
  MINIO_ACCESS_KEY: z.string().default('minioadmin'),
  MINIO_SECRET_KEY: z.string().default('minioadmin'),
  MINIO_BUCKET: z.string().default('rag-documents'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export type Env = z.infer<typeof envSchema>;
