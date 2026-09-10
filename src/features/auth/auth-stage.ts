export type AuthStage =
  | 'loading'
  | 'redirecting'
  | 'error'
  | 'signed-out'
  | 'token'
  | 'callback'
  | 'ready';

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
};

/**
 * One screen per login step. A persisted or live session always wins over a
 * transient SDK error — that is the "Authentication failed, refresh works" case.
 */
export function resolveAuthStage(input: ResolveAuthStageInput): AuthStage {
  const hasSession =
    input.hasPersistedSession || input.isAuthenticated || input.storeAuthed;

  if (input.isSigningOut) return 'loading';

  if (hasSession) {
    if (!input.isAuthenticated) {
      // Persisted idToken + a failed callback must not spin forever.
      if (input.hasError && (input.hasCallbackParams || input.isCallbackRoute)) {
        return 'error';
      }
      return 'loading';
    }
    if (input.tokenError || !input.storeAuthed) return 'token';
    if (input.isCallbackRoute) return 'callback';
    return 'ready';
  }

  if (input.signInStarted) return 'redirecting';
  if (input.hasCallbackParams && !input.hasError) return 'callback';
  if (input.hasError) return 'error';
  return 'signed-out';
}
