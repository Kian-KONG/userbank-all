type AuthStore = {
  getState: () => {
    auth: {
      sessionPhase: string;
      logtoPhase: string;
      apiToken: string | null;
    };
  };
  dispatch: (action: unknown) => unknown;
};

const SESSION_TOKEN = 'cookie';

let authStore: AuthStore | null = null;

export function attachAuthStore(store: AuthStore): void {
  authStore = store;
}

export async function getValidAuthToken(): Promise<string | null> {
  return authStore?.getState().auth.apiToken ?? null;
}

export async function forceRefreshAuthToken(): Promise<string | null> {
  return authStore?.getState().auth.apiToken ?? null;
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
    const store = authStore;
    const auth = store?.getState().auth;
    if (
      store
      && auth
      && auth.sessionPhase !== 'signing-out'
      && (auth.logtoPhase === 'authenticated' || auth.apiToken === SESSION_TOKEN)
    ) {
      const { logout } = await import('@/features/auth/model/auth-thunks');
      void store.dispatch(logout());
    }
  }

  return response;
}

/** @deprecated Cookie sessions do not refresh bearer tokens. */
export function setTokenRefresher(_refresher: (() => Promise<string | null>) | null): void {
  // no-op
}
