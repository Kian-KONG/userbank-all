import { randomUUID } from 'node:crypto';
import { db, conversations, conversationPersonas, messages, memories, sharedConversations, personas } from '../../plugins/db.js';
import { eq, asc, desc, and, inArray } from 'drizzle-orm';

export interface ChatCitation {
  id: string;
  title: string;
  snippet: string;
  chunkIndex?: number;
  url?: string;
}

export type ConversationMode = 'single' | 'group';

export interface ConversationRow {
  id: string;
  title: string;
  personaId: string | null;
  mode: ConversationMode;
  styleId?: string | null;
  groupId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationWithPersonas extends ConversationRow {
  personaIds: string[];
}

export interface MessageRow {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  personaId?: string | null;
  citations?: ChatCitation[] | null;
  createdAt: string;
}

// --- Conversation CRUD ---

export async function createConversation(
  title?: string,
  personaId?: string,
  groupId?: string | null,
  mode: ConversationMode = 'single',
): Promise<ConversationRow> {
  const now = new Date().toISOString();
  const id = randomUUID();
  const row = {
    id,
    title: title || '',
    personaId: personaId || null,
    mode,
    groupId: groupId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(conversations).values(row);
  return row;
}

export async function createConversationWithPersonas(
  title: string,
  personaIds: string[],
  groupId: string | null,
): Promise<ConversationWithPersonas> {
  const mode: ConversationMode = personaIds.length > 1 ? 'group' : 'single';
  const primaryPersonaId = mode === 'single' ? personaIds[0] : null;
  const conv = await createConversation(title, primaryPersonaId ?? undefined, groupId, mode);
  await setConversationPersonas(conv.id, personaIds);
  return { ...conv, personaIds };
}

export async function setConversationPersonas(conversationId: string, personaIds: string[]): Promise<void> {
  await db.delete(conversationPersonas).where(eq(conversationPersonas.conversationId, conversationId));
  if (personaIds.length === 0) return;
  await db.insert(conversationPersonas).values(
    personaIds.map((personaId, position) => ({
      conversationId,
      personaId,
      position,
    })),
  );
}

export async function getConversationPersonaIds(conversationId: string): Promise<string[]> {
  const rows = await db.select()
    .from(conversationPersonas)
    .where(eq(conversationPersonas.conversationId, conversationId))
    .orderBy(asc(conversationPersonas.position));
  if (rows.length > 0) {
    return rows.map((r) => r.personaId);
  }
  const conv = await getConversation(conversationId);
  return conv?.personaId ? [conv.personaId] : [];
}

export async function getConversation(id: string): Promise<ConversationRow | null> {
  const [conversation] = await db.select().from(conversations).where(eq(conversations.id, id)).limit(1);
  return (conversation ?? null) as ConversationRow | null;
}

export async function getConversationWithPersonas(id: string): Promise<ConversationWithPersonas | null> {
  const conv = await getConversation(id);
  if (!conv) return null;
  const personaIds = await getConversationPersonaIds(id);
  return { ...conv, personaIds };
}

export async function updateConversationPersona(conversationId: string, personaId: string): Promise<void> {
  await db.update(conversations)
    .set({ personaId, mode: 'single', updatedAt: new Date().toISOString() })
    .where(eq(conversations.id, conversationId));
  await setConversationPersonas(conversationId, [personaId]);
}

export async function listConversations(groupId?: string | null): Promise<ConversationWithPersonas[]> {
  if (!groupId) return [];

  const convRows = await db.select()
    .from(conversations)
    .where(eq(conversations.groupId, groupId))
    .orderBy(desc(conversations.updatedAt)) as ConversationRow[];

  if (convRows.length === 0) return [];

  const convIds = convRows.map((c) => c.id);
  const personaRows = await db.select()
    .from(conversationPersonas)
    .where(inArray(conversationPersonas.conversationId, convIds))
    .orderBy(asc(conversationPersonas.position));

  const personaMap = new Map<string, string[]>();
  for (const row of personaRows) {
    const list = personaMap.get(row.conversationId) ?? [];
    list.push(row.personaId);
    personaMap.set(row.conversationId, list);
  }

  const orgPersonas = await db.select({ id: personas.id })
    .from(personas)
    .where(eq(personas.groupId, groupId));
  const validPersonaIds = new Set(orgPersonas.map((p) => p.id));

  return convRows
    .map((conv) => ({
      ...conv,
      personaIds: (personaMap.get(conv.id) ?? (conv.personaId ? [conv.personaId] : []))
        .filter((id) => validPersonaIds.has(id)),
    }))
    .filter((conv) => conv.personaIds.length > 0);
}

export async function deleteConversation(id: string): Promise<boolean> {
  const conv = await getConversation(id);
  if (!conv) return false;
  await db.delete(conversationPersonas).where(eq(conversationPersonas.conversationId, id));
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
  personaId?: string | null,
): Promise<MessageRow> {
  const row: MessageRow = {
    id: randomUUID(),
    conversationId,
    role,
    content,
    personaId: personaId ?? null,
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
  items: { role: 'user' | 'assistant' | 'system'; content: string; personaId?: string | null }[],
): Promise<void> {
  if (items.length === 0) return;
  const now = new Date().toISOString();
  const rows = items.map(item => ({
    id: randomUUID(),
    conversationId,
    role: item.role,
    content: item.content,
    personaId: item.personaId ?? null,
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
