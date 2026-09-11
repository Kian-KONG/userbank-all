import {
  initialAuthState,
  type AuthState,
  type AuthView,
} from './model/types';
import { selectAuthViewFromState } from './model/select-auth-view';

export type AuthStage = AuthView;

export type ResolveAuthStageInput = {
  isSigningOut: boolean;
  hasError: boolean;
  isAuthenticated: boolean;
  storeAuthed: boolean;
  tokenError: boolean;
  isCallbackRoute: boolean;
  hasCallbackParams: boolean;
  hasPersistedSession: boolean;
  signInStarted: boolean;
  staleSessionMs: number | null;
};

export function authStateFromLegacyInput(input: ResolveAuthStageInput): AuthState {
  return {
    ...initialAuthState,
    logtoPhase: input.isAuthenticated ? 'authenticated' : 'anonymous',
    logtoError: input.hasError ? 'sdk' : null,
    sessionPhase: input.isSigningOut ? 'signing-out' : input.storeAuthed ? 'active' : 'idle',
    apiTokenPhase: input.tokenError ? 'unavailable' : input.storeAuthed ? 'ready' : 'idle',
    apiToken: input.storeAuthed ? 'legacy-store-token' : null,
    apiTokenFailReason: input.tokenError ? 'token-unavailable' : null,
    organizationId: input.storeAuthed ? 'legacy-org' : null,
    signInPhase: input.signInStarted ? 'redirecting' : 'idle',
    routeKind: input.isCallbackRoute ? 'callback' : 'app',
    hasCallbackParams: input.hasCallbackParams,
    hasPersistedSession: input.hasPersistedSession,
    staleStartedAt: input.staleSessionMs === null ? null : 0,
    nowMs: input.staleSessionMs ?? 0,
  };
}

export function resolveAuthStage(input: ResolveAuthStageInput): AuthStage {
  return selectAuthViewFromState(authStateFromLegacyInput(input));
}
