import { randomUUID } from 'node:crypto';
import { db, conversations, messages, memories, sharedConversations } from '../../plugins/db.js';
import { eq, asc, isNotNull, desc, and } from 'drizzle-orm';

export interface ChatCitation {
  id: string;
  title: string;
  snippet: string;
  chunkIndex?: number;
  url?: string;
}

export interface ConversationRow {
  id: string;
  title: string;
  personaId: string | null;
  groupId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MessageRow {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  citations?: ChatCitation[] | null;
  createdAt: string;
}

// --- Conversation CRUD ---

export async function createConversation(title?: string, personaId?: string, groupId?: string | null): Promise<ConversationRow> {
  const now = new Date().toISOString();
  const id = randomUUID();
  const row = { id, title: title || '', personaId: personaId || null, groupId: groupId ?? null, createdAt: now, updatedAt: now };
  await db.insert(conversations).values(row);
  return row;
}

export async function getConversation(id: string): Promise<ConversationRow | null> {
  const [conversation] = await db.select().from(conversations).where(eq(conversations.id, id)).limit(1);
  return (conversation ?? null) as ConversationRow | null;
}

export async function updateConversationPersona(conversationId: string, personaId: string): Promise<void> {
  await db.update(conversations)
    .set({ personaId, updatedAt: new Date().toISOString() })
    .where(eq(conversations.id, conversationId));
}

export async function listConversations(groupId?: string | null): Promise<ConversationRow[]> {
  if (!groupId) return [];
  const conditions = [
    isNotNull(conversations.personaId),
    eq(conversations.groupId, groupId),
  ];
  return await db.select()
    .from(conversations)
    .where(and(...conditions))
    .orderBy(desc(conversations.updatedAt)) as ConversationRow[];
}

export async function deleteConversation(id: string): Promise<boolean> {
  const conv = await getConversation(id);
  if (!conv) return false;
  await db.delete(memories).where(eq(memories.conversationId, id));
  await db.delete(messages).where(eq(messages.conversationId, id));
  await db.delete(sharedConversations).where(eq(sharedConversations.conversationId, id));
  await db.delete(conversations).where(eq(conversations.id, id));
  return true;
}

// --- Share CRUD ---

export interface ShareRow {
  id: string;
  conversationId: string;
  createdAt: string;
}

export async function createShare(conversationId: string): Promise<ShareRow> {
  const [existing] = await db.select().from(sharedConversations)
    .where(eq(sharedConversations.conversationId, conversationId)).limit(1);
  if (existing) return existing as ShareRow;

  const id = randomUUID().slice(0, 8);
  const row = { id, conversationId, createdAt: new Date().toISOString() };
  await db.insert(sharedConversations).values(row);
  return row;
}

export async function getShare(shareId: string): Promise<ShareRow | null> {
  const [row] = await db.select().from(sharedConversations)
    .where(eq(sharedConversations.id, shareId)).limit(1);
  return (row ?? null) as ShareRow | null;
}

export async function deleteShare(shareId: string): Promise<boolean> {
  const existing = await getShare(shareId);
  if (!existing) return false;
  await db.delete(sharedConversations).where(eq(sharedConversations.id, shareId));
  return true;
}

export async function deleteShareByConversationId(conversationId: string): Promise<boolean> {
  const [existing] = await db.select().from(sharedConversations)
    .where(eq(sharedConversations.conversationId, conversationId)).limit(1);
  if (!existing) return false;
  await db.delete(sharedConversations).where(eq(sharedConversations.conversationId, conversationId));
  return true;
}

// --- Message persistence ---

export async function saveMessage(
  conversationId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  citations?: ChatCitation[],
): Promise<MessageRow> {
  const row: MessageRow & { citations?: ChatCitation[] | null } = {
    id: randomUUID(),
    conversationId,
    role,
    content,
    citations: citations && citations.length > 0 ? citations : null,
    createdAt: new Date().toISOString(),
  };
  await db.insert(messages).values(row as any);
  await db.update(conversations)
    .set({ updatedAt: row.createdAt })
    .where(eq(conversations.id, conversationId));
  return row;
}

export async function saveMessages(
  conversationId: string,
  items: { role: 'user' | 'assistant' | 'system'; content: string }[],
): Promise<void> {
  if (items.length === 0) return;
  const now = new Date().toISOString();
  const rows = items.map(item => ({
    id: randomUUID(),
    conversationId,
    role: item.role,
    content: item.content,
    createdAt: now,
  }));
  await db.insert(messages).values(rows);
  await db.update(conversations)
    .set({ updatedAt: now })
    .where(eq(conversations.id, conversationId));
}

export async function getMessages(conversationId: string): Promise<MessageRow[]> {
  const rows = await db.select().from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt));
  return rows as MessageRow[];
}
