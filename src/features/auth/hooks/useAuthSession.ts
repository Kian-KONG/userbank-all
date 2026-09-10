import { useCallback, useEffect, useState } from 'react';
import { useHandleSignInCallback, useLogto } from '@logto/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants';
import { acquireApiAccessToken } from '@/features/auth/acquire-api-token';
import { resolveAuthStage, type AuthStage } from '@/features/auth/auth-stage';
import { setTokenRefresher } from '@/features/auth/fetch-with-auth';
import {
  clearLogtoSignInSession,
  getPostLogoutRedirectUri,
  getRedirectUri,
  logtoConfig,
  prefetchLogtoDiscovery,
  stripReauthQuery,
  warnOnLogtoConfigIssues,
} from '@/features/auth/logto-config';
import {
  hasInFlightLogtoSignIn,
  hasPersistedLogtoIdToken,
  isLogtoCallbackLocation,
} from '@/features/auth/logto-session';
import { useAuthStore, type UserProfile } from '@/stores/auth';

export type { AuthStage };

/** Survives React StrictMode remount; resets on full page load from nginx 302. */
let reauthKickoff = false;

export function useAuthSession() {
  const {
    isAuthenticated,
    isLoading,
    signIn,
    signOut,
    getAccessToken,
    getIdTokenClaims,
    error,
  } = useLogto();
  const { setSession, setSignOutFn, isAuthenticated: storeAuthed, isSigningOut } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [tokenError, setTokenError] = useState(false);
  const [tokenFailReason, setTokenFailReason] = useState<string | null>(null);
  const [signInStarted, setSignInStarted] = useState(false);
  const isCallbackRoute = isLogtoCallbackLocation(location.pathname, location.search);
  const hasPersistedSession = hasPersistedLogtoIdToken(logtoConfig.appId);
  const hasInFlightSignIn = hasInFlightLogtoSignIn(logtoConfig.appId);

  useHandleSignInCallback();

  useEffect(() => {
    warnOnLogtoConfigIssues();
    prefetchLogtoDiscovery();
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      setSignInStarted(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    setTokenRefresher(async () => {
      const result = await acquireApiAccessToken(getAccessToken, getIdTokenClaims);
      if (!result.ok) {
        return null;
      }
      setSession(result.token, result.organizationId);
      return result.token;
    });

    return () => setTokenRefresher(null);
  }, [getAccessToken, getIdTokenClaims, setSession]);

  const loadProfile = useCallback(async () => {
    try {
      const claims = await getIdTokenClaims();
      useAuthStore.getState().setProfile(toUserProfile(claims));
    } catch {
      useAuthStore.getState().setProfile(null);
    }
  }, [getIdTokenClaims]);

  const handleToken = useCallback((token: string, organizationId?: string) => {
    setSession(token, organizationId ?? null);
    setTokenError(false);
    setTokenFailReason(null);
    setSignOutFn(() => {
      void signOut(getPostLogoutRedirectUri());
    });
    void loadProfile();

    if (isCallbackRoute) {
      navigate(ROUTES.PERSONA, { replace: true });
    }
  }, [isCallbackRoute, loadProfile, navigate, setSession, setSignOutFn, signOut]);

  const requestAccessToken = useCallback(() => {
    const run = async () => {
      setTokenError(false);
      setTokenFailReason(null);

      const result = await acquireApiAccessToken(getAccessToken, getIdTokenClaims);
      authDebug('api access token result', result);

      if (result.ok) {
        handleToken(result.token, result.organizationId);
        return;
      }

      setTokenFailReason(result.reason);
      setTokenError(true);
    };

    run().catch(() => {
      setTokenFailReason('token-unavailable');
      setTokenError(true);
    });
  }, [getAccessToken, getIdTokenClaims, handleToken]);

  useEffect(() => {
    if (isSigningOut) return;
    if (isAuthenticated && !storeAuthed) {
      requestAccessToken();
    }
  }, [isAuthenticated, isSigningOut, requestAccessToken, storeAuthed]);

  useEffect(() => {
    if (isAuthenticated && storeAuthed && isCallbackRoute) {
      navigate(ROUTES.PERSONA, { replace: true });
    }
  }, [isAuthenticated, isCallbackRoute, navigate, storeAuthed]);

  const startFreshSignIn = useCallback(() => {
    setSignInStarted(true);
    clearLogtoSignInSession(logtoConfig.appId);
    void signIn(getRedirectUri());
  }, [signIn]);

  useEffect(() => {
    if (isCallbackRoute) return;

    const { nextSearch, shouldReauth } = stripReauthQuery(location.search);
    if (!shouldReauth) return;

    const nextUrl = `${location.pathname}${nextSearch ? `?${nextSearch}` : ''}${location.hash}`;
    navigate(nextUrl, { replace: true });

    if (isAuthenticated || reauthKickoff) return;
    reauthKickoff = true;
    startFreshSignIn();
  }, [
    isAuthenticated,
    isCallbackRoute,
    location.hash,
    location.pathname,
    location.search,
    navigate,
    startFreshSignIn,
  ]);

  const stage: AuthStage = resolveAuthStage({
    isSigningOut,
    isLoading,
    hasError: Boolean(error),
    isAuthenticated,
    storeAuthed,
    tokenError,
    isCallbackRoute,
    hasPersistedSession,
    hasInFlightSignIn,
    signInStarted,
  });

  return {
    stage,
    errorMessage: error?.message ?? null,
    tokenFailReason,
    signIn: startFreshSignIn,
    retryAccessToken: requestAccessToken,
  };
}

function authDebug(message: string, detail?: Record<string, unknown>): void {
  if (!import.meta.env.DEV) return;
  if (detail) {
    console.info('[auth-session]', message, detail);
    return;
  }
  console.info('[auth-session]', message);
}

function toUserProfile(claims: unknown): UserProfile {
  const record = (claims && typeof claims === 'object' ? claims : {}) as Record<string, unknown>;
  const readString = (value: unknown): string | null =>
    typeof value === 'string' && value.length > 0 ? value : null;

  return {
    sub: readString(record.sub),
    name: readString(record.name),
    username: readString(record.username),
    email: readString(record.email),
    picture: readString(record.picture),
  };
}
