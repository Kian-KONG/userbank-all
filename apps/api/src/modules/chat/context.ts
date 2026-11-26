import { randomUUID } from 'node:crypto';
import { db, conversations, conversationPersonas, messages, memories, personas } from '../../plugins/db.js';
import { eq, asc, desc, and, inArray, or } from 'drizzle-orm';

export interface ChatCitation {
  id: string;
  title: string;
  snippet: string;
  chunkIndex?: number;
  url?: string;
  score?: number;
  evidence?: 'grounded' | 'low_evidence' | 'abstain';
}

export type ConversationMode = 'single' | 'group';

export interface ConversationRow {
  id: string;
  title: string;
  personaId: string | null;
  mode: ConversationMode;
  styleId?: string | null;
  groupId: string | null;
  userId: string | null;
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
  evidence?: string | null;
  createdAt: string;
}

// --- Conversation CRUD ---

export async function createConversation(
  title?: string,
  personaId?: string,
  groupId?: string | null,
  mode: ConversationMode = 'single',
  userId?: string | null,
): Promise<ConversationRow> {
  const now = new Date().toISOString();
  const id = randomUUID();
  const row = {
    id,
    title: title || '',
    personaId: personaId || null,
    mode,
    groupId: groupId ?? null,
    userId: userId ?? null,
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
  userId: string,
): Promise<ConversationWithPersonas> {
  const mode: ConversationMode = personaIds.length > 1 ? 'group' : 'single';
  const primaryPersonaId = mode === 'single' ? personaIds[0] : null;
  const conv = await createConversation(title, primaryPersonaId ?? undefined, groupId, mode, userId);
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

export async function listConversations(
  groupId?: string | null,
  userId?: string | null,
): Promise<ConversationWithPersonas[]> {
  if (!groupId || !userId) return [];

  const convRows = await db.select()
    .from(conversations)
    .where(and(
      eq(conversations.groupId, groupId),
      eq(conversations.userId, userId),
    ))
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
    .where(and(
      eq(personas.groupId, groupId),
      or(
        eq(personas.source, 'seed'),
        eq(personas.userId, userId),
      ),
    ));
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
  await db.delete(conversations).where(eq(conversations.id, id));
  return true;
}

// --- Message persistence ---

export async function saveMessage(
  conversationId: string,
  role: 'user' | 'assistant' | 'system',
  content: string,
  citations?: ChatCitation[],
  personaId?: string | null,
  evidence?: string | null,
): Promise<MessageRow> {
  const row: MessageRow = {
    id: randomUUID(),
    conversationId,
    role,
    content,
    personaId: personaId ?? null,
    citations: citations && citations.length > 0 ? citations : null,
    evidence: evidence ?? null,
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
