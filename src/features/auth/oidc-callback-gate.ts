/**
 * Logto's useHandleSignInCallback only exchanges `?code=` when
 * `!isAuthenticated`. A leftover idToken makes the SDK skip the new code and
 * refresh with the previous (often consumed) token — org API tokens then 400
 * ("Could not get an organization access token") while the unused grant sits
 * in Logto. Do not acquire the API token until the callback has finished.
 */
export function shouldAcquireApiToken(input: {
  isSigningOut: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  storeAuthed: boolean;
  hasCallbackParams: boolean;
}): boolean {
  if (input.isSigningOut || input.isLoading) return false;
  if (input.hasCallbackParams) return false;
  return input.isAuthenticated && !input.storeAuthed;
}

export function shouldRecoverStolenOidcCallback(input: {
  hasCallbackParams: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  callbackCompleted: boolean;
}): boolean {
  return input.hasCallbackParams
    && input.isAuthenticated
    && !input.isLoading
    && !input.callbackCompleted;
}
