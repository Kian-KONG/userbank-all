import { randomUUID } from 'node:crypto';
import { db, memories } from '../../plugins/db.js';
import { eq, desc } from 'drizzle-orm';

export interface MemoryRow {
  id: string;
  conversationId: string;
  type: 'preference' | 'fact' | 'persona' | 'knowledge';
  content: string;
  embedding: string | null; // legacy column; no longer written by API
  createdAt: string;
}

export async function saveMemory(
  conversationId: string,
  type: MemoryRow['type'],
  content: string,
): Promise<MemoryRow> {
  const row = {
    id: randomUUID(),
    conversationId,
    type,
    content,
    embedding: null,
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

export async function deleteMemory(id: string): Promise<boolean> {
  const [existing] = await db.select().from(memories).where(eq(memories.id, id)).limit(1);
  if (!existing) return false;
  await db.delete(memories).where(eq(memories.id, id));
  return true;
}

export interface RelevantMemory {
  content: string;
  type: string;
  score: number;
}

/** Return recent long-term memories (no embedding similarity). */
export async function retrieveMemories(
  conversationId: string,
  limit: number = 5,
): Promise<RelevantMemory[]> {
  const rows = await db.select().from(memories)
    .where(eq(memories.conversationId, conversationId))
    .orderBy(desc(memories.createdAt))
    .limit(limit);

  return (rows as MemoryRow[]).map((m) => ({
    content: m.content,
    type: m.type,
    score: 1,
  }));
}
