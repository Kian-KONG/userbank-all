export type LogtoPhase = 'unknown' | 'anonymous' | 'authenticated';
export type SignInPhase = 'idle' | 'redirecting';
export type SessionPhase = 'idle' | 'active' | 'signing-out';
export type ApiTokenPhase = 'idle' | 'hydrating' | 'ready' | 'unavailable';
export type RouteKind = 'app' | 'callback';

export type AuthView =
  | 'loading'
  | 'redirecting'
  | 'error'
  | 'signed-out'
  | 'token'
  | 'callback'
  | 'ready';

export type AuthSessionKind =
  | 'signing-out'
  | 'awaiting-token'
  | 'live-callback'
  | 'live-app'
  | 'restoring-stale'
  | 'restoring'
  | 'redirecting'
  | 'oidc-callback'
  | 'sdk-error'
  | 'anonymous';

export type ApiTokenFailReason =
  | 'missing-resource'
  | 'missing-organization'
  | 'token-unavailable';

export type UnauthorizedDecision = 'pass-through' | 'refresh-and-retry' | 'logout';
export type ReauthDecision = 'ignore' | 'restart-sign-in';

export interface UserProfile {
  sub: string | null;
  name: string | null;
  username: string | null;
  email: string | null;
  picture: string | null;
}

export interface OrgMembership {
  id: string;
  name: string | null;
}

export interface AuthState {
  logtoPhase: LogtoPhase;
  logtoError: string | null;
  signInPhase: SignInPhase;
  sessionPhase: SessionPhase;
  apiTokenPhase: ApiTokenPhase;
  apiToken: string | null;
  apiTokenFailReason: ApiTokenFailReason | null;
  organizationId: string | null;
  availableOrganizations: OrgMembership[];
  profile: UserProfile | null;
  routeKind: RouteKind;
  hasCallbackParams: boolean;
  hasPersistedSession: boolean;
  staleStartedAt: number | null;
  nowMs: number;
}

export const STALE_SESSION_MS = 15_000;
export const SIGN_OUT_WATCHDOG_MS = 10_000;
export const TOKEN_EXPIRY_BUFFER_SEC = 5 * 60;

export const initialAuthState: AuthState = {
  logtoPhase: 'unknown',
  logtoError: null,
  signInPhase: 'idle',
  sessionPhase: 'idle',
  apiTokenPhase: 'idle',
  apiToken: null,
  apiTokenFailReason: null,
  organizationId: null,
  availableOrganizations: [],
  profile: null,
  routeKind: 'app',
  hasCallbackParams: false,
  hasPersistedSession: false,
  staleStartedAt: null,
  nowMs: 0,
};
