import { randomUUID } from 'node:crypto';
import { db, memories } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';
import { embed } from '../indexing/embedding.client.js';
import { env } from '../../config/env.js';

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
  return db.select().from(memories)
    .where(eq(memories.conversationId, conversationId))
    .all() as MemoryRow[];
}

export async function getAllMemories(): Promise<MemoryRow[]> {
  return db.select().from(memories).all() as MemoryRow[];
}

export async function deleteMemory(id: string): Promise<boolean> {
  const existing = db.select().from(memories).where(eq(memories.id, id)).get();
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

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// --- Extraction (LLM-powered, runs after each turn) ---

const EXTRACTION_PROMPT = `Extract key long-term memories from this conversation turn. Return ONLY a JSON array of objects with "type" and "content" fields.
Types: "preference" (user likes/dislikes), "fact" (important factual information), "persona" (user identity/role), "knowledge" (domain knowledge shared).
If nothing noteworthy, return []. Do NOT include trivial chitchat.

IMPORTANT: Your entire response must be valid JSON array only, no other text.

Example: [{"type":"preference","content":"User prefers concise answers"},{"type":"fact","content":"User is working on a hydrology research paper"}]`;

export async function extractMemories(
  conversationId: string,
  userMessage: string,
  assistantResponse: string,
): Promise<void> {
  try {
    const response = await fetch(env.LLM_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        messages: [
          { role: 'system', content: EXTRACTION_PROMPT },
          { role: 'user', content: `User: ${userMessage}\nAssistant: ${assistantResponse}` },
        ],
        temperature: 0.1,
        max_tokens: 500,
        stream: false,
      }),
    });

    if (!response.ok) return;

    const data = await response.json() as any;
    const text = data.choices?.[0]?.message?.content;
    if (!text) return;

    // Parse JSON from LLM response (handle markdown code blocks)
    const jsonStr = text.replace(/```json\n?/g, '').replace(/```/g, '').trim();
    const extracted = JSON.parse(jsonStr) as { type: string; content: string }[];

    for (const item of extracted) {
      if (!item.content || !item.type) continue;
      const validTypes = ['preference', 'fact', 'persona', 'knowledge'];
      const type = validTypes.includes(item.type) ? item.type as MemoryRow['type'] : 'fact';

      // Embed the memory for future retrieval
      const [memoryEmbedding] = await embed([item.content]);

      await saveMemory(conversationId, type, item.content, memoryEmbedding);
    }
  } catch {
    // Memory extraction is best-effort, never block the main flow
  }
}

// --- Format memories for system prompt ---

export function formatMemoriesForContext(memories: RelevantMemory[]): string | null {
  if (memories.length === 0) return null;

  // Group by type
  const prefs = memories.filter(m => m.type === 'preference');
  const facts = memories.filter(m => m.type === 'fact' || m.type === 'knowledge');
  const personas = memories.filter(m => m.type === 'persona');

  const parts: string[] = [];
  if (personas.length > 0) {
    parts.push(`User profile: ${personas.map(m => m.content).join('; ')}`);
  }
  if (prefs.length > 0) {
    parts.push(`User preferences: ${prefs.map(m => m.content).join('; ')}`);
  }
  if (facts.length > 0) {
    parts.push(`Known facts: ${facts.map(m => m.content).join('; ')}`);
  }

  return parts.join('\n');
}
