import { randomUUID } from 'node:crypto';
import { db, memories } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { cosineSimilarity } from '../../utils/index.js';

export interface MemoryRow {
  id: string;
  conversationId: string;
  type: 'preference' | 'fact' | 'persona' | 'knowledge';
  content: string;
  embedding: string | null; // JSON number[]
  createdAt: string;
}

// --- Storage ---

export async function saveMemory(
  conversationId: string,
  type: MemoryRow['type'],
  content: string,
  embedding?: number[],
): Promise<MemoryRow> {
  const row = {
    id: randomUUID(),
    conversationId,
    type,
    content,
    embedding: embedding ? JSON.stringify(embedding) : null,
    createdAt: new Date().toISOString(),
  };
  await db.insert(memories).values(row);
  return row;
}

export async function getMemoriesByConversation(conversationId: string): Promise<MemoryRow[]> {
  const rows = await db.select().from(memories)
    .where(eq(memories.conversationId, conversationId));
  return rows as MemoryRow[];
}

export async function getAllMemories(): Promise<MemoryRow[]> {
  return await db.select().from(memories) as MemoryRow[];
}

export async function deleteMemory(id: string): Promise<boolean> {
  const [existing] = await db.select().from(memories).where(eq(memories.id, id)).limit(1);
  if (!existing) return false;
  await db.delete(memories).where(eq(memories.id, id));
  return true;
}

// --- Retrieval ---

export interface RelevantMemory {
  content: string;
  type: string;
  score: number;
}

/**
 * Search long-term memories by embedding similarity.
 * Embeds the question, then computes cosine similarity against all stored memories.
 */
export async function retrieveMemories(
  questionEmbedding: number[],
  limit: number = 5,
): Promise<RelevantMemory[]> {
  const all = await getAllMemories();
  if (all.length === 0) return [];

  const scored = all
    .map(m => {
      if (!m.embedding) return { content: m.content, type: m.type, score: 0 };
      try {
        const emb = JSON.parse(m.embedding) as number[];
        return { content: m.content, type: m.type, score: cosineSimilarity(questionEmbedding, emb) };
      } catch {
        return { content: m.content, type: m.type, score: 0 };
      }
    })
    .filter(m => m.score > 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}

