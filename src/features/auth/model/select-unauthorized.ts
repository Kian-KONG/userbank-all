import type { AuthState, UnauthorizedDecision } from './types';

export function decideUnauthorized(
  state: AuthState,
  input: { hadBearerToken: boolean; refreshFailed: boolean },
): UnauthorizedDecision {
  if (!input.hadBearerToken) {
    return 'pass-through';
  }
  if (input.refreshFailed) {
    return 'logout';
  }
  if (state.sessionPhase === 'signing-out') {
    return 'pass-through';
  }
  return 'refresh-and-retry';
}
