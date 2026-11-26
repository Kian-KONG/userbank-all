import type { Persona } from '@/types/persona';

function localeKey(language: string): string {
  return language.split('-')[0]?.toLowerCase() || 'en';
}

export function stripMarkdownEmphasis(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1');
}

export function personaDisplayDescription(
  persona: Persona | undefined,
  language: string,
  fallback = '',
  options?: { keepMarkdown?: boolean },
): string {
  if (!persona) return fallback;
  const localized = persona.traits?.localized?.[localeKey(language)]?.description?.trim();
  const text = localized || persona.description?.trim() || persona.traits?.identity || fallback;
  if (!text) return fallback;
  return options?.keepMarkdown ? text : stripMarkdownEmphasis(text);
}

export function personaDisplayCategory(persona: Persona, language: string): string | undefined {
  const localized = persona.traits?.localized?.[localeKey(language)]?.category?.trim();
  if (localized) return localized;
  return persona.traits?.category?.trim() || undefined;
}
