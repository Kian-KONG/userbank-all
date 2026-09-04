import { randomUUID } from 'node:crypto';
import { db, personas, personaDocuments, conversations } from '../../plugins/db.js';
import { and, eq, isNotNull, or, sql } from 'drizzle-orm';

export interface PersonaTraits {
  // ── Classification ──────────────────────────────────────────────────
  segment?: 'B2C' | 'B2B';
  category?: string;
  lastConversationTime?: string;
  conversationCount?: number;
  /** Long-form display text for the persona detail/edit page */
  detailProfile?: string;

  // ── Common fields (B2C and B2B) ────────────────────────────────────
  /** Male, female, or unisex */
  gender?: 'male' | 'female' | 'unisex';
  age?: number;
  location?: string;
  /** HVAC / interview markets this persona covers (ISO-like codes, not nationality). */
  markets?: Array<'JP' | 'KR' | 'CN' | 'TW' | 'TH'>;
  /** Marital status and children, e.g. "Married, two children" */
  familyInfo?: string;
  /** 3-4 sentence description of core personality traits */
  personality?: string;
  /** Myers-Briggs type, e.g. "ENTJ" */
  mbti?: string;

  // ── B2C-specific fields ────────────────────────────────────────────
  /** 1-2 leisure activities */
  hobby?: string;
  /** Job title and industry */
  profession?: string;
  /** Shopping preferences and decision-making style */
  consumptionBehavior?: string;
  /** How they interact with products/services */
  usageBehavior?: string;
  /** 2-3 core motivations or desires */
  needs?: string;
  /** 2-3 key challenges or frustrations */
  problems?: string;

  // ── B2B-specific fields ────────────────────────────────────────────
  companyName?: string;
  /** Primary business vertical */
  industrySector?: string;
  /** Revenue center or product line */
  businessUnit?: string;
  /** Functional team or operational branch */
  department?: string;
  jobTitle?: string;
  /** Management philosophy and team leadership approach */
  leadershipStyle?: string;
  /** Key internal and external partners */
  strategicPartnerships?: string;
  /** High-level strategic goals with measurable outcomes (KRAs) */
  strategicPriorities?: string;
  /** Business pain points and needs */
  painPoints?: string;
  /** Low-dimensional tendencies that tie answers together (not an answer key). */
  latentAxes?: Record<string, string>;

  // ── Legacy/general fields ──────────────────────────────────────────
  identity?: string;
  expertise?: string[];
  preferences?: string[];
  goals?: string[];
  style?: string;
}

export interface PersonaContext {
  newsQuery?: string;
  aliases?: string[];
  topics?: string[];
  locale?: string;
}

export interface Persona {
  id: string;
  name: string;
  systemPrompt: string;
  description: string;
  model: string;
  temperature: number;
  avatar: string | null;
  traits: PersonaTraits;
  context: PersonaContext;
  newsEnabled: boolean;
  source: string;
  groupId: string | null;
  userId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePersonaInput {
  name: string;
  systemPrompt?: string;
  description?: string;
  model?: string;
  temperature?: number;
  avatar?: string;
  traits?: PersonaTraits;
  context?: PersonaContext;
  newsEnabled?: boolean;
  groupId?: string | null;
  userId?: string | null;
}

export interface UpdatePersonaInput {
  name?: string;
  systemPrompt?: string;
  description?: string;
  model?: string;
  temperature?: number;
  avatar?: string;
  traits?: PersonaTraits;
  context?: PersonaContext;
  newsEnabled?: boolean;
}

export async function listPersonas(groupId: string, userSub: string): Promise<Persona[]> {
  const list = await db.select().from(personas)
    .where(and(
      eq(personas.groupId, groupId),
      or(
        eq(personas.source, 'seed'),
        eq(personas.userId, userSub),
      ),
    ))
    .orderBy(personas.createdAt) as Persona[];

  const conversationStats = await db
    .select({
      personaId: conversations.personaId,
      conversationCount: sql<number>`count(*)::int`,
      lastConversationTime: sql<string | null>`max(${conversations.updatedAt})`,
    })
    .from(conversations)
    .where(and(
      eq(conversations.groupId, groupId),
      eq(conversations.userId, userSub),
      eq(conversations.mode, 'single'),
      isNotNull(conversations.personaId),
    ))
    .groupBy(conversations.personaId);

  const statsByPersona = new Map(
    conversationStats.map((stat) => [stat.personaId, stat]),
  );

  return list.map((persona) => {
    const stats = statsByPersona.get(persona.id);
    return {
      ...persona,
      traits: {
        ...persona.traits,
        conversationCount: stats?.conversationCount ?? 0,
        lastConversationTime: stats?.lastConversationTime ?? undefined,
      },
    };
  });
}

export async function getPersona(id: string): Promise<Persona | null> {
  const [persona] = await db.select().from(personas).where(eq(personas.id, id)).limit(1);
  return (persona ?? null) as Persona | null;
}

export async function listNewsEnabledPersonas(groupId: string): Promise<Persona[]> {
  return await db
    .select()
    .from(personas)
    .where(and(eq(personas.newsEnabled, true), eq(personas.groupId, groupId)))
    .orderBy(personas.createdAt) as Persona[];
}

export async function listAllNewsEnabledPersonas(): Promise<Persona[]> {
  return await db
    .select()
    .from(personas)
    .where(eq(personas.newsEnabled, true))
    .orderBy(personas.createdAt) as Persona[];
}

export async function createPersona(input: CreatePersonaInput): Promise<Persona> {
  const now = new Date().toISOString();
  const persona: Persona = {
    id: randomUUID(),
    name: input.name,
    systemPrompt: input.systemPrompt ?? '',
    description: input.description ?? '',
    model: input.model ?? 'gemini-3.5-flash',
    temperature: input.temperature ?? 0.7,
    avatar: input.avatar ?? null,
    traits: input.traits ?? {},
    context: input.context ?? {},
    newsEnabled: input.newsEnabled ?? false,
    source: 'user',
    groupId: input.groupId ?? null,
    userId: input.userId ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(personas).values(persona);
  return persona;
}

export async function updatePersona(id: string, input: UpdatePersonaInput): Promise<Persona | null> {
  const existing = await getPersona(id);
  if (!existing) return null;

  const updated: Persona = {
    ...existing,
    name: input.name ?? existing.name,
    systemPrompt: input.systemPrompt ?? existing.systemPrompt,
    description: input.description ?? existing.description,
    model: input.model ?? existing.model,
    temperature: input.temperature ?? existing.temperature,
    avatar: input.avatar !== undefined ? input.avatar : existing.avatar,
    traits: input.traits !== undefined ? input.traits : existing.traits,
    context: input.context !== undefined ? input.context : existing.context,
    newsEnabled: input.newsEnabled !== undefined ? input.newsEnabled : existing.newsEnabled,
    updatedAt: new Date().toISOString(),
  };

  await db.update(personas).set(updated).where(eq(personas.id, id));
  return updated;
}

export async function deletePersona(id: string): Promise<boolean> {
  const existing = await getPersona(id);
  if (!existing) return false;
  if (existing.source === 'seed') return false;
  await db.transaction(async (tx) => {
    await tx.delete(personaDocuments).where(eq(personaDocuments.personaId, id));
    await tx.delete(personas).where(eq(personas.id, id));
  });
  return true;
}
