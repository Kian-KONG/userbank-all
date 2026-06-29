import { createHash } from 'node:crypto';
import { getRedis } from '../../plugins/queue.js';
import type { CachedRAG } from '../chat/cache.js';

const GROUP_VERSION_PREFIX = 'knowledge:version:';
const CONV_RAG_PREFIX = 'rag:conv:';
const CONV_RAG_TTL = 3600; // 1 hour

export function buildConversationRagCacheKey(
  conversationId: string,
  groupId: string,
  version: number,
  personaId?: string,
): string {
  return `${CONV_RAG_PREFIX}${conversationId}:${groupId}:${personaId || 'global'}:v${version}`;
}

export async function getKnowledgeGroupVersion(groupId: string): Promise<number> {
  const raw = await getRedis().get(`${GROUP_VERSION_PREFIX}${groupId}`);
  return raw ? parseInt(raw, 10) : 0;
}

/** Bump monotonic version and invalidate derived Redis caches for a knowledge group. */
export async function bumpKnowledgeGroupVersion(groupId: string): Promise<number> {
  const version = await getRedis().incr(`${GROUP_VERSION_PREFIX}${groupId}`);
  return version;
}

export async function getCachedConversationRAG(
  conversationId: string,
  groupId: string,
  version: number,
  personaId?: string,
): Promise<CachedRAG | null> {
  const key = buildConversationRagCacheKey(conversationId, groupId, version, personaId);
  const raw = await getRedis().get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CachedRAG;
  } catch {
    return null;
  }
}

export async function setCachedConversationRAG(
  conversationId: string,
  groupId: string,
  version: number,
  personaId: string | undefined,
  payload: CachedRAG,
): Promise<void> {
  const key = buildConversationRagCacheKey(conversationId, groupId, version, personaId);
  await getRedis().set(key, JSON.stringify(payload), 'EX', CONV_RAG_TTL);
}

export function hashGroupChunkStats(chunkCount: number, searchTextCount: number, vectorCount: number): string {
  return createHash('sha256')
    .update(`${chunkCount}:${searchTextCount}:${vectorCount}`)
    .digest('hex')
    .slice(0, 12);
}
