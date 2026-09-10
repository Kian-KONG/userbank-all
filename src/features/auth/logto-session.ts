/** Browser storage keys used by `@logto/browser` (`logto:${appId}:${item}`). */

export function logtoItemKey(appId: string, item: string): string {
  return `logto:${appId}:${item}`;
}

export function hasPersistedLogtoIdToken(
  appId: string,
  storage: Pick<Storage, 'getItem'> | undefined = getLocalStorage(),
): boolean {
  if (!appId || !storage) return false;
  try {
    return Boolean(storage.getItem(logtoItemKey(appId, 'idToken')));
  } catch {
    return false;
  }
}

export function hasInFlightLogtoSignIn(
  appId: string,
  storage: Pick<Storage, 'getItem'> | undefined = getSessionStorage(),
): boolean {
  if (!appId || !storage) return false;
  try {
    return Boolean(
      storage.getItem(logtoItemKey(appId, 'signInSession')) ?? storage.getItem(`logto:${appId}`),
    );
  } catch {
    return false;
  }
}

export function hasOidcCallbackParams(search: string): boolean {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return params.has('code') && params.has('state');
}

export function normalizePathname(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

export function isLogtoCallbackPath(pathname: string): boolean {
  return normalizePathname(pathname) === '/callback';
}

export function isLogtoCallbackLocation(pathname: string, search: string): boolean {
  return isLogtoCallbackPath(pathname) || hasOidcCallbackParams(search);
}

function getLocalStorage(): Pick<Storage, 'getItem'> | undefined {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

function getSessionStorage(): Pick<Storage, 'getItem'> | undefined {
  try {
    return sessionStorage;
  } catch {
    return undefined;
  }
}
