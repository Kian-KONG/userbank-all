import { devAuthDefaultSub } from '@/features/auth/dev-auth-config';

const STORAGE_KEY = 'userbank:dev-auth';

/** Matches old dev-login ids such as dev-b359a87e-77f1-4fa8-9acf-59ba72b954b3 */
const LEGACY_RANDOM_DEV_SUB =
  /^dev-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DevAuthSession {
  accessToken: string;
  organizationId: string;
  email: string;
  sub: string;
}

export function readDevAuthSession(): DevAuthSession | null {
  const raw = sessionStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    const session = JSON.parse(raw) as DevAuthSession;
    if (!session.accessToken || !session.organizationId) {
      return null;
    }
    if (isJwtExpired(session.accessToken)) {
      clearDevAuthSession();
      return null;
    }
    return session;
  } catch {
    clearDevAuthSession();
    return null;
  }
}

export function writeDevAuthSession(session: DevAuthSession): void {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearDevAuthSession(): void {
  sessionStorage.removeItem(STORAGE_KEY);
}

export function isLegacyRandomDevSub(sub: string): boolean {
  return LEGACY_RANDOM_DEV_SUB.test(sub);
}

function jwtSubject(token: string): string | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? '')) as { sub?: string };
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** True when a cached dev session still uses a one-off random sub instead of the stable default. */
export function devSessionNeedsSubUpgrade(session: DevAuthSession): boolean {
  const activeSub = jwtSubject(session.accessToken) ?? session.sub;
  return activeSub !== devAuthDefaultSub && isLegacyRandomDevSub(activeSub);
}

function isJwtExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? '')) as { exp?: number };
    if (typeof payload.exp !== 'number') {
      return false;
    }
    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}
