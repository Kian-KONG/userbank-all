import { createHash } from 'node:crypto';
import { redis } from '../../plugins/queue.js';

const EMBEDDING_PREFIX = 'emb:';
const RAG_PREFIX = 'rag:';
const EMBEDDING_TTL = 3600;       // 1 hour
const RAG_CACHE_TTL = 300;        // 5 minutes

function hashKey(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

// --- Embedding cache ---

export async function getCachedEmbedding(text: string): Promise<number[] | null> {
  const key = `${EMBEDDING_PREFIX}${hashKey(text)}`;
  const raw = await redis.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as number[];
  } catch {
    return null;
  }
}

export async function setCachedEmbedding(text: string, embedding: number[]): Promise<void> {
  const key = `${EMBEDDING_PREFIX}${hashKey(text)}`;
  await redis.set(key, JSON.stringify(embedding), 'EX', EMBEDDING_TTL);
}

// --- RAG search result cache ---

export interface CachedRAG {
  texts: string[];
  citations: { id: string; title: string; snippet: string }[];
}

export async function getCachedRAGResults(questionHash: string): Promise<CachedRAG | null> {
  const key = `${RAG_PREFIX}${questionHash}`;
  const raw = await redis.get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    // Backward compat: old cache stored string[] directly
    if (Array.isArray(parsed)) return { texts: parsed, citations: [] };
    return parsed as CachedRAG;
  } catch {
    return null;
  }
}

export async function setCachedRAGResults(questionHash: string, texts: string[], citations: { id: string; title: string; snippet: string }[]): Promise<void> {
  const key = `${RAG_PREFIX}${questionHash}`;
  const payload: CachedRAG = { texts, citations };
  await redis.set(key, JSON.stringify(payload), 'EX', RAG_CACHE_TTL);
}

// --- LLM response semantic cache (simple hash of last user message) ---

export async function getCachedLLMResponse(userMessageHash: string): Promise<string | null> {
  const key = `llm:${userMessageHash}`;
  return await redis.get(key);
}

export async function setCachedLLMResponse(userMessageHash: string, response: string): Promise<void> {
  const key = `llm:${userMessageHash}`;
  await redis.set(key, response, 'EX', 600); // 10 minutes
}
