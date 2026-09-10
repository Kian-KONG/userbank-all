/** Nginx sends this after an auth-domain OIDC resume 400 so the SPA can restart login. */
export const reauthQueryParam = 'reauth';

export function shouldRestartSignInAfterResumeFailure(input: {
  shouldReauth: boolean;
  isAuthenticated: boolean;
  isSigningOut: boolean;
}): boolean {
  return input.shouldReauth && !input.isAuthenticated && !input.isSigningOut;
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
