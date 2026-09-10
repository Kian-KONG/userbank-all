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
  isLoading: boolean;
  hasError: boolean;
  isAuthenticated: boolean;
  storeAuthed: boolean;
  tokenError: boolean;
  isCallbackRoute: boolean;
  hasPersistedSession: boolean;
  hasInFlightSignIn: boolean;
  signInStarted: boolean;
};

/**
 * Map Logto + app session flags to a screen. Do not use Logto `isLoading` to
 * hide the Sign in button when there is no persisted session and no in-flight login.
 */
export function resolveAuthStage(input: ResolveAuthStageInput): AuthStage {
  const restoringSession =
    input.hasPersistedSession || input.isAuthenticated || input.storeAuthed;
  // Only this click (`signInStarted`) or /callback. Leftover PKCE in
  // sessionStorage used to keep "Redirecting to sign in" forever after a
  // bounced /sign-in — the spinner has no second signIn() call.
  const finishingSignIn = input.signInStarted || input.isCallbackRoute;

  if (input.isSigningOut) return 'loading';
  if (input.hasError) return 'error';

  if (finishingSignIn && !input.isAuthenticated) {
    const orphanCallback =
      input.isCallbackRoute &&
      !input.isLoading &&
      !input.hasInFlightSignIn &&
      !input.signInStarted;

    if (orphanCallback) return 'signed-out';
    if (input.isCallbackRoute) return 'callback';
    return 'redirecting';
  }

  if (!restoringSession) return 'signed-out';
  if (input.isLoading && !input.isAuthenticated) return 'loading';
  if (!input.isAuthenticated) return 'signed-out';
  if (input.tokenError || !input.storeAuthed) return 'token';
  if (input.isCallbackRoute) return 'callback';
  return 'ready';
}
