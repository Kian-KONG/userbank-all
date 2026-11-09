import { store } from '@/app/store';
import { logout } from '@/features/auth/model/auth-thunks';

const SESSION_TOKEN = 'cookie';

export async function getValidAuthToken(): Promise<string | null> {
  return store.getState().auth.apiToken;
}

export async function forceRefreshAuthToken(): Promise<string | null> {
  return store.getState().auth.apiToken;
}

export async function getAuthHeaderRecord(
  extra: Record<string, string> = {},
): Promise<Record<string, string>> {
  return extra;
}

export async function fetchWithAuth(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  const response = await fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 401) {
    const auth = store.getState().auth;
    if (auth.sessionPhase !== 'signing-out' && (auth.logtoPhase === 'authenticated' || auth.apiToken === SESSION_TOKEN)) {
      void store.dispatch(logout());
    }
  }

  return response;
}

/** @deprecated Cookie sessions do not refresh bearer tokens. */
export function setTokenRefresher(_refresher: (() => Promise<string | null>) | null): void {
  // no-op
}
