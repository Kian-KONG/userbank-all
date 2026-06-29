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

// --- Native RAG document chunks cache (ACL + group version aware) ---

const DOC_CHUNKS_PREFIX = 'native:doc-chunks:';
const DOC_CHUNKS_TTL = 1800; // 30 minutes

export interface NativeDocChunkCacheEntry {
  documentId: string;
  filename: string;
  content: string;
  chunkIndex: number;
  sourcePageNumber?: number | null;
}

export function buildNativeDocChunksCacheKey(
  groupId: string,
  userSub: string,
  version: number,
): string {
  return `${DOC_CHUNKS_PREFIX}${groupId}:${userSub}:${version}`;
}

export async function getCachedNativeDocChunks(
  groupId: string,
  userSub: string,
  version: number,
): Promise<NativeDocChunkCacheEntry[] | null> {
  const raw = await getRedis().get(buildNativeDocChunksCacheKey(groupId, userSub, version));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as NativeDocChunkCacheEntry[];
  } catch {
    return null;
  }
}

export async function setCachedNativeDocChunks(
  groupId: string,
  userSub: string,
  version: number,
  chunks: NativeDocChunkCacheEntry[],
): Promise<void> {
  await getRedis().set(
    buildNativeDocChunksCacheKey(groupId, userSub, version),
    JSON.stringify(chunks),
    'EX',
    DOC_CHUNKS_TTL,
  );
}

/** @deprecated Use buildNativeDocChunksCacheKey with userSub and version. */
export function buildNativeDocChunksCacheKeyLegacy(groupId: string): string {
  return `${DOC_CHUNKS_PREFIX}${groupId}`;
}

/** @deprecated Use getCachedNativeDocChunks with userSub and version. */
export async function getCachedDocChunks(groupId: string): Promise<NativeDocChunkCacheEntry[] | null> {
  const raw = await getRedis().get(buildNativeDocChunksCacheKeyLegacy(groupId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as NativeDocChunkCacheEntry[];
  } catch {
    return null;
  }
}

/** @deprecated Use setCachedNativeDocChunks with userSub and version. */
export async function setCachedDocChunks(groupId: string, chunks: NativeDocChunkCacheEntry[]): Promise<void> {
  await getRedis().set(buildNativeDocChunksCacheKeyLegacy(groupId), JSON.stringify(chunks), 'EX', DOC_CHUNKS_TTL);
}

export interface CachedDocChunks extends NativeDocChunkCacheEntry {
  /** @deprecated Use chunkIndex */
  index: number;
}
