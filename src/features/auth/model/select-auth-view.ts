import {
  STALE_SESSION_MS,
  type AuthSessionKind,
  type AuthState,
  type AuthView,
} from './types';

export const AUTH_VIEW_BY_KIND: Record<AuthSessionKind, AuthView> = {
  'signing-out': 'loading',
  'awaiting-token': 'token',
  'live-callback': 'callback',
  'live-app': 'ready',
  'restoring-stale': 'error',
  restoring: 'loading',
  redirecting: 'redirecting',
  'oidc-callback': 'callback',
  'sdk-error': 'error',
  anonymous: 'signed-out',
};

export function hasOrgApiToken(state: AuthState): boolean {
  return Boolean(state.apiToken) && state.apiTokenPhase === 'ready';
}

export function hasClientSession(state: AuthState): boolean {
  const flags = [
    state.hasPersistedSession,
    state.logtoPhase === 'authenticated',
    state.sessionPhase === 'active',
  ];
  return flags.includes(true);
}

export function classifyAuthSession(state: AuthState): AuthSessionKind {
  if (state.sessionPhase === 'signing-out') {
    return 'signing-out';
  }

  if (hasClientSession(state)) {
    if (state.logtoPhase !== 'authenticated') {
      return isStaleRestoreExpired(state) ? 'restoring-stale' : 'restoring';
    }
    if (!hasOrgApiToken(state)) {
      return 'awaiting-token';
    }
    return state.routeKind === 'callback' ? 'live-callback' : 'live-app';
  }

  if (state.signInPhase === 'redirecting') {
    return 'redirecting';
  }
  if (state.hasCallbackParams && state.logtoError === null) {
    return 'oidc-callback';
  }
  if (state.logtoError !== null) {
    return 'sdk-error';
  }
  return 'anonymous';
}

export function selectAuthViewFromState(state: AuthState): AuthView {
  return AUTH_VIEW_BY_KIND[classifyAuthSession(state)];
}

export function isStaleRestoreExpired(state: AuthState): boolean {
  if (state.logtoError === null || state.staleStartedAt === null) {
    return false;
  }
  return state.nowMs - state.staleStartedAt >= STALE_SESSION_MS;
}
