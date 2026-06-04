import { randomUUID } from 'node:crypto';
import { db, personas, personaDocuments } from '../../plugins/db.js';
import { and, eq, or } from 'drizzle-orm';

export interface PersonaTraits {
  identity?: string;
  age?: number;
  gender?: 'male' | 'female';
  location?: string;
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

export async function listPersonas(groupId?: string | null): Promise<Persona[]> {
  if (groupId) {
    return await db.select().from(personas)
      .where(or(eq(personas.groupId, groupId), eq(personas.source, 'seed')))
      .orderBy(personas.createdAt) as Persona[];
  }
  return await db.select().from(personas)
    .where(eq(personas.source, 'seed'))
    .orderBy(personas.createdAt) as Persona[];
}

export async function getPersona(id: string): Promise<Persona | null> {
  const [persona] = await db.select().from(personas).where(eq(personas.id, id)).limit(1);
  return (persona ?? null) as Persona | null;
}

export async function listNewsEnabledPersonas(groupId?: string | null): Promise<Persona[]> {
  const scope = groupId
    ? or(eq(personas.groupId, groupId), eq(personas.source, 'seed'))
    : eq(personas.source, 'seed');

  return await db
    .select()
    .from(personas)
    .where(and(eq(personas.newsEnabled, true), scope))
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
    model: input.model ?? 'deepseek-v4-pro',
    temperature: input.temperature ?? 0.7,
    avatar: input.avatar ?? null,
    traits: input.traits ?? {},
    context: input.context ?? {},
    newsEnabled: input.newsEnabled ?? false,
    source: 'user',
    groupId: input.groupId ?? null,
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
