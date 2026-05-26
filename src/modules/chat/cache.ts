import { createHash } from 'node:crypto';
import { getRedis } from '../../plugins/queue.js';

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
  const raw = await getRedis().get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as number[];
  } catch {
    return null;
  }
}

export async function setCachedEmbedding(text: string, embedding: number[]): Promise<void> {
  const key = `${EMBEDDING_PREFIX}${hashKey(text)}`;
  await getRedis().set(key, JSON.stringify(embedding), 'EX', EMBEDDING_TTL);
}

// --- RAG search result cache ---

export interface CachedRAG {
  texts: string[];
  citations: { id: string; title: string; snippet: string }[];
}

export async function getCachedRAGResults(questionHash: string, personaId?: string): Promise<CachedRAG | null> {
  const key = `${RAG_PREFIX}${personaId || 'global'}:${questionHash}`;
  const raw = await getRedis().get(key);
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

export async function setCachedRAGResults(questionHash: string, personaId: string | undefined, texts: string[], citations: { id: string; title: string; snippet: string }[]): Promise<void> {
  const key = `${RAG_PREFIX}${personaId || 'global'}:${questionHash}`;
  const payload: CachedRAG = { texts, citations };
  await getRedis().set(key, JSON.stringify(payload), 'EX', RAG_CACHE_TTL);
}

// --- Native RAG document chunks cache ---

const DOC_CHUNKS_KEY = 'native:doc-chunks';
const DOC_CHUNKS_TTL = 600; // 10 minutes

export interface CachedDocChunks {
  documentId: string;
  filename: string;
  content: string;
  index: number;
}

export async function getCachedDocChunks(): Promise<CachedDocChunks[] | null> {
  const raw = await getRedis().get(DOC_CHUNKS_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CachedDocChunks[];
  } catch {
    return null;
  }
}

export async function setCachedDocChunks(chunks: CachedDocChunks[]): Promise<void> {
  await getRedis().set(DOC_CHUNKS_KEY, JSON.stringify(chunks), 'EX', DOC_CHUNKS_TTL);
}
