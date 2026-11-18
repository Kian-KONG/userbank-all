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

/** Remove every account's remembered organization on logout. */
export function clearSelectedOrganizations(): void {
  if (!canUseStorage()) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    // private mode / quota
  }
}
