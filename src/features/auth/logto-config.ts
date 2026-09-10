import { UserScope, type LogtoConfig } from '@logto/react';

export const logtoResource = import.meta.env.VITE_LOGTO_RESOURCE?.trim();
/**
 * Optional fixed BU org for single-BU deployments.
 * Leave unset when multiple BUs share one frontend — org is taken from the user token.
 */
export const logtoOrganizationId = import.meta.env.VITE_LOGTO_ORGANIZATION_ID?.trim();

/** env = one frontend build per BU; token = one shared frontend, org from Logto claims. */
export const organizationBinding: 'env' | 'token' = logtoOrganizationId ? 'env' : 'token';

/** Backend routes always call requireOrgId today. */
export const requiresOrganizationContext = true;
/** Reserved: set true only for a future platform BU that can switch/read all orgs. */
export const organizationSwitchingEnabled = false;

export const logtoConfig: LogtoConfig = {
  endpoint: import.meta.env.VITE_LOGTO_ENDPOINT ?? 'http://localhost:3001',
  appId: import.meta.env.VITE_LOGTO_APP_ID ?? 'logto-app-id',
  scopes: [UserScope.Email, UserScope.Organizations],
  // Empty prompt skips the /consent hop. prompt=consent was bouncing the first
  // login after logout back to www with session.not_found.
  prompt: [],
  ...(logtoResource ? { resources: [logtoResource] } : {}),
};

/** Nginx sends this after an auth-domain OIDC resume 400 so the SPA can restart login. */
export const reauthQueryParam = 'reauth';

export function getRedirectUri() {
  return import.meta.env.VITE_LOGTO_REDIRECT ?? `${window.location.origin}/callback`;
}

/** Drop an in-flight PKCE login only. Do not clear localStorage (theme, tokens, prefs). */
export function clearLogtoSignInSession(
  appId: string,
  storage: Pick<Storage, 'removeItem'> | undefined = getSessionStorage(),
): void {
  if (!appId || !storage) return;
  storage.removeItem(`logto:${appId}:signInSession`);
  storage.removeItem(`logto:${appId}`);
}

export function stripReauthQuery(search: string): { nextSearch: string; shouldReauth: boolean } {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const shouldReauth = params.get(reauthQueryParam) === '1';
  if (!shouldReauth) {
    return { nextSearch: search.startsWith('?') ? search.slice(1) : search, shouldReauth: false };
  }
  params.delete(reauthQueryParam);
  return { nextSearch: params.toString(), shouldReauth: true };
}

function getSessionStorage(): Pick<Storage, 'removeItem'> | undefined {
  try {
    return sessionStorage;
  } catch {
    return undefined;
  }
}

export function getPostLogoutRedirectUri() {
  return import.meta.env.VITE_LOGTO_POST_LOGOUT_REDIRECT ?? window.location.origin;
}

export function getLogtoConfigIssues(): string[] {
  const issues: string[] = [];

  if (!import.meta.env.VITE_LOGTO_APP_ID?.trim()) {
    issues.push('VITE_LOGTO_APP_ID is missing');
  }
  if (!logtoResource) {
    issues.push('VITE_LOGTO_RESOURCE is required for backend API access');
  }
  if (requiresOrganizationContext && organizationBinding === 'token') {
    issues.push('Shared-frontend mode: each user must belong to exactly one Logto organization');
  }

  return issues;
}

/** Warm HTTP cache so Sign in does not wait on discovery. Safe to call often. */
export function prefetchLogtoDiscovery(): void {
  const endpoint = String(logtoConfig.endpoint ?? '').replace(/\/$/, '');
  if (!endpoint.startsWith('http')) return;
  void fetch(`${endpoint}/oidc/.well-known/openid-configuration`).catch(() => undefined);
}

export function warnOnLogtoConfigIssues(): void {
  if (!import.meta.env.DEV) return;

  console.info(`[logto-config] organizationBinding=${organizationBinding}`);
  for (const issue of getLogtoConfigIssues()) {
    console.warn(`[logto-config] ${issue}`);
  }
}
