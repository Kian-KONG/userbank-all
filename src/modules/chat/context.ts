import { randomUUID } from 'node:crypto';
import { db, conversations, messages } from '../../plugins/db.js';
import { eq, asc } from 'drizzle-orm';
import type { ChatMessage } from './types.js';

// --- Token estimation (~3.5 chars/token avg for mixed EN/ZH, conservative for 1M planning) ---
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

// DeepSeek v4-pro context window: 1,048,576 tokens (:1M)
// Reserve ~32K for response + overhead
const CONTEXT_LIMIT = 1_016_000;

export interface ConversationRow {
  id: string;
  title: string;
  personaId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MessageRow {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  createdAt: string;
}

// --- Conversation CRUD ---

export async function createConversation(title?: string, personaId?: string): Promise<ConversationRow> {
  const now = new Date().toISOString();
  const id = randomUUID();
  const row = { id, title: title || '', personaId: personaId || null, createdAt: now, updatedAt: now };
  await db.insert(conversations).values(row);
  return row;
}

export async function getConversation(id: string): Promise<ConversationRow | null> {
  return (db.select().from(conversations).where(eq(conversations.id, id)).get() ?? null) as ConversationRow | null;
}

export async function listConversations(): Promise<ConversationRow[]> {
  return db.select().from(conversations).all() as ConversationRow[];
}

export async function deleteConversation(id: string): Promise<boolean> {
  const conv = await getConversation(id);
  if (!conv) return false;
  await db.delete(messages).where(eq(messages.conversationId, id));
  await db.delete(conversations).where(eq(conversations.id, id));
  return true;
}

// --- Message persistence ---

export async function saveMessage(
  conversationId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
): Promise<MessageRow> {
  const row = {
    id: randomUUID(),
    conversationId,
    role,
    content,
    createdAt: new Date().toISOString(),
  };
  await db.insert(messages).values(row);
  await db.update(conversations)
    .set({ updatedAt: row.createdAt })
    .where(eq(conversations.id, conversationId));
  return row;
}

export async function getMessages(conversationId: string): Promise<MessageRow[]> {
  return db.select().from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt))
    .all() as MessageRow[];
}

// --- Token-aware context builder (1M-maximizing strategy) ---

export interface BudgetedContext {
  messages: ChatMessage[];
  totalTokens: number;
  truncated: boolean;
}

/**
 * 1M context strategy (DeepSeek v4-pro):
 *
 *   Short-term memory: all raw conversation messages loaded from DB.
 *   1M tokens holds ~300K words — enough for hundreds of turns.
 *   No summarization, no truncation for normal use.
 *
 *   Only if conversation exceeds 1M (extremely rare):
 *   drop oldest messages from context, prepend a compact summary.
 */
export async function buildContext(
  conversationId: string,
  incomingMessages: ChatMessage[],
  ragContext?: string,
): Promise<BudgetedContext> {
  const history = await getMessages(conversationId);

  const allMessages = [
    ...history.map(m => ({ role: m.role as ChatMessage['role'], content: m.content })),
    ...incomingMessages,
  ];

  // Count tokens
  let totalTokens = 0;
  for (const msg of allMessages) {
    totalTokens += estimateTokens(typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content));
  }

  // Normal case: everything fits in 1M context
  if (totalTokens <= CONTEXT_LIMIT) {
    const result: ChatMessage[] = [];
    if (ragContext) {
      result.push({
        role: 'system',
        content: `Use the following retrieved context to answer. If irrelevant, ignore it.\n\nContext:\n${ragContext}`,
      });
      totalTokens += estimateTokens(ragContext);
    }
    result.push(...allMessages);
    return { messages: result, totalTokens, truncated: false };
  }

  // Extreme case: exceed 1M — keep newest messages within budget
  const result: ChatMessage[] = [];
  let usedTokens = 0;
  let truncated = false;

  if (ragContext) {
    const ragMsg = { role: 'system' as const, content: `Context:\n${ragContext}` };
    result.push(ragMsg);
    usedTokens += estimateTokens(ragMsg.content);
  }

  for (let i = allMessages.length - 1; i >= 0; i--) {
    const msg = allMessages[i];
    const msgTokens = estimateTokens(typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content));
    if (usedTokens + msgTokens > CONTEXT_LIMIT) { truncated = true; break; }
    result.splice(1, 0, msg);
    usedTokens += msgTokens;
  }

  if (truncated && history.length > 0) {
    result.splice(1, 0, {
      role: 'system',
      content: `[Earlier messages truncated to fit 1M context limit]`,
    });
  }

  return { messages: result, totalTokens: usedTokens, truncated };
}

// Remove summarizeHistory — not needed with 1M context

// --- RAG trigger heuristic ---

let lastQuestionEmbedding: number[] | null = null;
const RAG_SIMILARITY_THRESHOLD = 0.85;

export function shouldTriggerRAG(questionEmbedding: number[]): boolean {
  if (!lastQuestionEmbedding) return true;

  const similarity = cosineSimilarity(questionEmbedding, lastQuestionEmbedding);
  lastQuestionEmbedding = questionEmbedding;
  return similarity < RAG_SIMILARITY_THRESHOLD;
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
