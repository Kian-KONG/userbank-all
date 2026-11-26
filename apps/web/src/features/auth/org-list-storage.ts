import type { OrgMembership } from '@/features/auth/org-membership';
import { namedOrganizations, organizationDisplayName } from '@/features/auth/org-membership';

const STORAGE_PREFIX = 'userbank:org-list:';

function canUseStorage(): boolean {
  return typeof localStorage !== 'undefined'
    && typeof localStorage.getItem === 'function'
    && typeof localStorage.setItem === 'function';
}

function storageKey(sub: string): string {
  return `${STORAGE_PREFIX}${sub}`;
}

export function readPersistedOrgList(sub: string | null | undefined): OrgMembership[] {
  if (!sub || !canUseStorage()) return [];
  try {
    const raw = localStorage.getItem(storageKey(sub));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { organizations?: unknown };
    if (!Array.isArray(parsed?.organizations)) return [];
    const result: OrgMembership[] = [];
    for (const entry of parsed.organizations) {
      if (!entry || typeof entry !== 'object') continue;
      const id = typeof (entry as { id?: unknown }).id === 'string'
        ? (entry as { id: string }).id.trim()
        : '';
      if (!id) continue;
      const name = organizationDisplayName((entry as { name?: unknown }).name as string | null, id);
      if (!name) continue;
      result.push({ id, name });
    }
    return result;
  } catch {
    return [];
  }
}

export function persistOrgList(
  sub: string | null | undefined,
  organizations: readonly OrgMembership[],
): void {
  if (!sub || !canUseStorage()) return;
  const named = namedOrganizations(organizations);
  if (named.length === 0) return;
  try {
    localStorage.setItem(storageKey(sub), JSON.stringify({ organizations: named }));
  } catch {
    // private mode / quota
  }
}

/** Remove every account's cached organization list on logout. */
export function clearPersistedOrgLists(): void {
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
