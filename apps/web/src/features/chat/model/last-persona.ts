const LAST_PERSONA_KEY = 'lastPersonaId';

function canUseStorage(): boolean {
  return typeof localStorage !== 'undefined'
    && typeof localStorage.getItem === 'function'
    && typeof localStorage.setItem === 'function';
}

export function persistLastPersona(ids: string[]): void {
  if (!canUseStorage() || !ids[0]) return;
  localStorage.setItem(LAST_PERSONA_KEY, ids[0]);
}

export function getLastPersonaId(): string | null {
  if (!canUseStorage()) return null;
  return localStorage.getItem(LAST_PERSONA_KEY);
}

export function clearLastPersona(): void {
  if (!canUseStorage()) return;
  localStorage.removeItem(LAST_PERSONA_KEY);
}
