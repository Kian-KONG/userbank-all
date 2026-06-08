const STORAGE_KEY = 'userbank:dev-auth';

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
