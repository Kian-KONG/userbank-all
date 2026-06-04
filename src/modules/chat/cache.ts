import { createHash } from 'node:crypto';
import { getRedis } from '../../plugins/queue.js';

const EMBEDDING_PREFIX = 'emb:';
const RAG_PREFIX = 'rag:';
const EMBEDDING_TTL = 3600;       // 1 hour
const RAG_CACHE_TTL = 300;        // 5 minutes

function hashKey(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

export function buildEmbeddingCacheKey(text: string): string {
  return `${EMBEDDING_PREFIX}${hashKey(text)}`;
}

// --- Embedding cache ---

export async function getCachedEmbedding(text: string): Promise<number[] | null> {
  const key = buildEmbeddingCacheKey(text);
  const raw = await getRedis().get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as number[];
  } catch {
    return null;
  }
}

export async function setCachedEmbedding(text: string, embedding: number[]): Promise<void> {
  const key = buildEmbeddingCacheKey(text);
  await getRedis().set(key, JSON.stringify(embedding), 'EX', EMBEDDING_TTL);
}

// --- RAG search result cache ---

export interface CachedRAG {
  texts: string[];
  citations: { id: string; title: string; snippet: string }[];
}

function ragScope(groupId: string, personaId?: string): string {
  return `${groupId}:${personaId || 'global'}`;
}

export function buildRAGCacheKey(questionHash: string, groupId: string, personaId?: string): string {
  return `${RAG_PREFIX}${ragScope(groupId, personaId)}:${questionHash}`;
}

export async function getCachedRAGResults(questionHash: string, groupId: string, personaId?: string): Promise<CachedRAG | null> {
  const key = buildRAGCacheKey(questionHash, groupId, personaId);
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

export async function setCachedRAGResults(
  questionHash: string,
  groupId: string,
  personaId: string | undefined,
  texts: string[],
  citations: { id: string; title: string; snippet: string }[],
): Promise<void> {
  const key = buildRAGCacheKey(questionHash, groupId, personaId);
  const payload: CachedRAG = { texts, citations };
  await getRedis().set(key, JSON.stringify(payload), 'EX', RAG_CACHE_TTL);
}

// --- Native RAG document chunks cache ---

const DOC_CHUNKS_PREFIX = 'native:doc-chunks:';
const DOC_CHUNKS_TTL = 600; // 10 minutes

export function buildNativeDocChunksCacheKey(groupId: string): string {
  return `${DOC_CHUNKS_PREFIX}${groupId}`;
}

export interface CachedDocChunks {
  documentId: string;
  filename: string;
  content: string;
  index: number;
}

export async function getCachedDocChunks(groupId: string): Promise<CachedDocChunks[] | null> {
  const raw = await getRedis().get(buildNativeDocChunksCacheKey(groupId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CachedDocChunks[];
  } catch {
    return null;
  }
}

export async function setCachedDocChunks(groupId: string, chunks: CachedDocChunks[]): Promise<void> {
  await getRedis().set(buildNativeDocChunksCacheKey(groupId), JSON.stringify(chunks), 'EX', DOC_CHUNKS_TTL);
}
