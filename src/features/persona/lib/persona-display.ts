import type { Persona } from '@/types/persona';

function localeKey(language: string): string {
  return language.split('-')[0]?.toLowerCase() || 'en';
}

export function personaDisplayDescription(
  persona: Persona | undefined,
  language: string,
  fallback = '',
): string {
  if (!persona) return fallback;
  const localized = persona.traits?.localized?.[localeKey(language)]?.description?.trim();
  if (localized) return localized;
  return persona.description?.trim() || persona.traits?.identity || fallback;
}

export function personaDisplayCategory(persona: Persona, language: string): string | undefined {
  const localized = persona.traits?.localized?.[localeKey(language)]?.category?.trim();
  if (localized) return localized;
  return persona.traits?.category?.trim() || undefined;
}
