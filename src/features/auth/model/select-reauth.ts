import type { AuthState, ReauthDecision } from './types';

export function decideReauth(state: AuthState, shouldReauth: boolean): ReauthDecision {
  if (!shouldReauth) {
    return 'ignore';
  }
  if (state.sessionPhase === 'signing-out') {
    return 'ignore';
  }
  if (state.logtoPhase === 'authenticated') {
    return 'ignore';
  }
  return 'restart-sign-in';
}
