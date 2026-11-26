import { getPersona } from './persona.service.js';

export const DEFAULT_PERSONA_TEMPERATURE = 0.7;

export interface PersonaRuntime {
  id: string;
  name: string;
  systemPrompt: string;
  temperature: number;
  groupId: string | null;
  userId: string | null;
  source: string;
  segment?: 'B2C' | 'B2B';
  category?: string;
}

function normalizeTemperature(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_PERSONA_TEMPERATURE;
  }
  return value;
}

export function toPersonaRuntime(persona: {
  id: string;
  name: string;
  systemPrompt: string;
  temperature: number;
  groupId: string | null;
  userId: string | null;
  source: string;
  traits?: { segment?: 'B2C' | 'B2B'; category?: string };
}): PersonaRuntime {
  return {
    id: persona.id,
    name: persona.name,
    systemPrompt: persona.systemPrompt ?? '',
    temperature: normalizeTemperature(persona.temperature),
    groupId: persona.groupId,
    userId: persona.userId,
    source: persona.source,
    segment: persona.traits?.segment,
    category: persona.traits?.category,
  };
}

export async function resolvePersonaRuntime(id: string): Promise<PersonaRuntime | null> {
  const persona = await getPersona(id);
  if (!persona) return null;
  return toPersonaRuntime(persona);
}
