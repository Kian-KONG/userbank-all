const STORAGE_PREFIX = 'userbank:selected-org:';

function canUseStorage(): boolean {
  return typeof localStorage !== 'undefined'
    && typeof localStorage.getItem === 'function'
    && typeof localStorage.setItem === 'function';
}

function storageKey(sub: string): string {
  return `${STORAGE_PREFIX}${sub}`;
}

export function readSelectedOrganization(sub: string | null | undefined): string | null {
  if (!sub || !canUseStorage()) return null;
  try {
    const value = localStorage.getItem(storageKey(sub))?.trim();
    return value || null;
  } catch {
    return null;
  }
}

export function persistSelectedOrganization(
  sub: string | null | undefined,
  orgId: string,
): void {
  if (!sub || !orgId || !canUseStorage()) return;
  try {
    localStorage.setItem(storageKey(sub), orgId);
  } catch {
    // private mode / quota
  }
}
