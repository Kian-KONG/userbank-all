import { store } from '@/app/store';
import { decideUnauthorized } from '@/features/auth/model/select-unauthorized';
import { hydrateApiToken, logout } from '@/features/auth/model/auth-thunks';

export async function getValidAuthToken(): Promise<string | null> {
  const result = await store.dispatch(hydrateApiToken({ force: false }));
  if (hydrateApiToken.fulfilled.match(result)) {
    return result.payload;
  }
  return store.getState().auth.apiToken;
}

export async function forceRefreshAuthToken(): Promise<string | null> {
  const result = await store.dispatch(hydrateApiToken({ force: true }));
  if (hydrateApiToken.fulfilled.match(result)) {
    return result.payload;
  }
  return null;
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
  if (response.status !== 401) {
    return response;
  }

  const first = decideUnauthorized(store.getState().auth, {
    hadBearerToken: Boolean(token),
    refreshFailed: false,
  });

  switch (first) {
    case 'pass-through':
      return response;
    case 'logout':
      void store.dispatch(logout());
      return response;
    case 'refresh-and-retry': {
      const freshToken = await forceRefreshAuthToken();
      if (freshToken) {
        headers.set('Authorization', `Bearer ${freshToken}`);
        return fetch(input, { ...init, headers });
      }
      const second = decideUnauthorized(store.getState().auth, {
        hadBearerToken: true,
        refreshFailed: true,
      });
      if (second === 'logout') {
        void store.dispatch(logout());
      }
      return response;
    }
    default:
      return response;
  }
}

/** @deprecated Token refresh lives in `hydrateApiToken`. Kept for dev-auth until it binds the gateway. */
export function setTokenRefresher(_refresher: (() => Promise<string | null>) | null): void {
  // no-op: Logto/dev sessions bind AuthGateway instead
}
