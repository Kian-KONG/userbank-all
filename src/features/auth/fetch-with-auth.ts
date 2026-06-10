import { getAuthToken, useAuthStore } from '@/stores/auth';

const EXPIRY_BUFFER_SEC = 5 * 60;

type TokenRefresher = () => Promise<string | null>;

let tokenRefresher: TokenRefresher | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setTokenRefresher(refresher: TokenRefresher | null): void {
  tokenRefresher = refresher;
}

function getJwtExp(token: string): number | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1] ?? '')) as { exp?: number };
    return typeof payload.exp === 'number' ? payload.exp : null;
  } catch {
    return null;
  }
}

function shouldRefreshToken(token: string): boolean {
  const exp = getJwtExp(token);
  if (exp === null) {
    return false;
  }
  const now = Math.floor(Date.now() / 1000);
  return exp <= now + EXPIRY_BUFFER_SEC;
}

async function runTokenRefresh(force: boolean): Promise<string | null> {
  const currentToken = getAuthToken();
  if (!force && currentToken && !shouldRefreshToken(currentToken)) {
    return currentToken;
  }

  if (!tokenRefresher) {
    return currentToken;
  }

  if (!refreshInFlight) {
    refreshInFlight = tokenRefresher().finally(() => {
      refreshInFlight = null;
    });
  }

  return refreshInFlight;
}

export async function getValidAuthToken(): Promise<string | null> {
  return runTokenRefresh(false);
}

export async function forceRefreshAuthToken(): Promise<string | null> {
  return runTokenRefresh(true);
}

export async function getAuthHeaderRecord(
  extra: Record<string, string> = {},
): Promise<Record<string, string>> {
  const token = await getValidAuthToken();
  if (!token) {
    return extra;
  }
  return { ...extra, Authorization: `Bearer ${token}` };
}

export async function fetchWithAuth(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const token = await getValidAuthToken();
  const headers = new Headers(init?.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response = await fetch(input, { ...init, headers });

  if (response.status === 401 && tokenRefresher) {
    const freshToken = await forceRefreshAuthToken();
    if (freshToken) {
      headers.set('Authorization', `Bearer ${freshToken}`);
      response = await fetch(input, { ...init, headers });
    } else {
      useAuthStore.getState().logout();
    }
  }

  return response;
}
