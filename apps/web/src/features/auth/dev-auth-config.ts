const DEV_AUTH_FLAG = import.meta.env.VITE_DEV_AUTH_ENABLED === 'true';

/**
 * Dev auth is only active in Vite dev builds (`import.meta.env.DEV`).
 * Production bundles cannot enable it even if the env var is mis-set.
 */
export const isDevAuthEnabled = import.meta.env.DEV && DEV_AUTH_FLAG;

export const devAuthDefaultOrgId = import.meta.env.VITE_DEV_AUTH_DEFAULT_ORG_ID?.trim()
  || 'local-dev';

export const devAuthDefaultEmail = import.meta.env.VITE_DEV_AUTH_DEFAULT_EMAIL?.trim()
  || 'dev@localhost';

/** Must match API DEV_AUTH_DEFAULT_SUB when no cached session exists. */
export const devAuthDefaultSub = import.meta.env.VITE_DEV_AUTH_DEFAULT_SUB?.trim()
  || 'dev-local-user';

export function warnOnDevAuthConfig(): void {
  if (!import.meta.env.DEV) return;

  if (DEV_AUTH_FLAG) {
    console.info('[dev-auth] enabled — auto-signing in with local Better Auth credentials');
    return;
  }

  console.info('[dev-auth] disabled — using email/password sign-in');
}
