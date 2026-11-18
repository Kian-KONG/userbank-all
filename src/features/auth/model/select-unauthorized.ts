import type { AuthState, UnauthorizedDecision } from './types';

const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS']);

/**
 * Only idempotent requests may be replayed after a 401 token refresh.
 * Replaying a POST (e.g. chat send) could duplicate server-side side effects.
 */
export function isIdempotentMethod(method: string | null | undefined): boolean {
  return IDEMPOTENT_METHODS.has((method ?? 'GET').toUpperCase());
}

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
