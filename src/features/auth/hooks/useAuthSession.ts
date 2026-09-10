import { useCallback, useEffect, useState } from 'react';
import { useHandleSignInCallback, useLogto } from '@logto/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants';
import { acquireApiAccessToken } from '@/features/auth/acquire-api-token';
import { resolveAuthStage, type AuthStage } from '@/features/auth/auth-stage';
import { setTokenRefresher } from '@/features/auth/fetch-with-auth';
import {
  clearLogtoPersistedTokens,
  clearLogtoSignInSession,
  getPostLogoutRedirectUri,
  getRedirectUri,
  logtoConfig,
  prefetchLogtoDiscovery,
  warnOnLogtoConfigIssues,
} from '@/features/auth/logto-config';
import {
  shouldRestartSignInAfterResumeFailure,
  stripReauthQuery,
} from '@/features/auth/logto-reauth';
import {
  hasOidcCallbackParams,
  hasPersistedLogtoIdToken,
  isLogtoCallbackLocation,
} from '@/features/auth/logto-session';
import { buildLogtoEndSessionUrl } from '@/features/auth/logto-sign-out';
import { useAuthStore, type UserProfile } from '@/stores/auth';

export type { AuthStage };

/** Prevents a second signIn() from overwriting PKCE before the browser leaves. */
let signInInFlight = false;

export function useAuthSession() {
  const {
    isAuthenticated,
    signIn,
    getAccessToken,
    getIdToken,
    getIdTokenClaims,
    clearAllTokens,
    error,
  } = useLogto();
  const { setSession, setSignOutFn, isAuthenticated: storeAuthed, isSigningOut } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [tokenError, setTokenError] = useState(false);
  const [tokenFailReason, setTokenFailReason] = useState<string | null>(null);
  const [signInStarted, setSignInStarted] = useState(false);
  const [staleSessionMs, setStaleSessionMs] = useState<number | null>(null);
  const isCallbackRoute = isLogtoCallbackLocation(location.pathname, location.search);
  const hasCallbackParams = hasOidcCallbackParams(location.search);
  const hasPersistedSession = hasPersistedLogtoIdToken(logtoConfig.appId);

  useHandleSignInCallback();

  useEffect(() => {
    warnOnLogtoConfigIssues();
    prefetchLogtoDiscovery();
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      signInInFlight = false;
      setSignInStarted(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (error) {
      signInInFlight = false;
    }
  }, [error]);

  useEffect(() => {
    // Mirrors hasSession in auth-stage.ts: a persisted idToken, a live SDK
    // session, or a store session that failed to re-authenticate.
    const isStaleSession =
      (hasPersistedSession || storeAuthed) && !isAuthenticated;
    if (!isStaleSession) {
      setStaleSessionMs(null);
      return;
    }
    const startedAt = Date.now();
    setStaleSessionMs(0);
    const timer = window.setTimeout(() => {
      setStaleSessionMs(Date.now() - startedAt);
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [hasPersistedSession, isAuthenticated, storeAuthed]);

  useEffect(() => {
    if (!isSigningOut) return;
    const timer = window.setTimeout(() => {
      useAuthStore.getState().resetSigningOut();
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [isSigningOut]);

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
      void (async () => {
        let idToken: string | undefined;
        try {
          idToken = (await getIdToken()) ?? undefined;
        } catch {
          idToken = undefined;
        }
        try {
          await clearAllTokens();
        } catch {
          // still send the browser to Logto end-session
        }
        window.location.assign(
          buildLogtoEndSessionUrl({
            endpoint: String(logtoConfig.endpoint ?? ''),
            appId: logtoConfig.appId,
            postLogoutRedirectUri: getPostLogoutRedirectUri(),
            idToken,
          }),
        );
      })();
    });
    void loadProfile();

    if (isCallbackRoute) {
      navigate(ROUTES.PERSONA, { replace: true });
    }
  }, [clearAllTokens, getIdToken, isCallbackRoute, loadProfile, navigate, setSession, setSignOutFn]);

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

  const startSignIn = useCallback(() => {
    if (signInInFlight || isAuthenticated) return;
    signInInFlight = true;
    setSignInStarted(true);
    void signIn(getRedirectUri());
  }, [isAuthenticated, signIn]);

  /**
   * Token stage can fail with a live Logto session but no API grant (missing
   * resource scope). Retry cannot fix that — clear tokens and RP logout so the
   * user gets a real Sign in page and a fresh authorize with current scopes.
   */
  const recoverFromTokenFailure = useCallback(() => {
    void (async () => {
      let idToken: string | undefined;
      try {
        idToken = (await getIdToken()) ?? undefined;
      } catch {
        idToken = undefined;
      }
      try {
        await clearAllTokens();
      } catch {
        // fall through to manual storage wipe
      }
      clearLogtoPersistedTokens(logtoConfig.appId);
      clearLogtoSignInSession(logtoConfig.appId);
      setSession(null);
      setTokenError(false);
      setTokenFailReason(null);
      signInInFlight = false;
      setSignInStarted(false);
      window.location.assign(
        buildLogtoEndSessionUrl({
          endpoint: String(logtoConfig.endpoint ?? ''),
          appId: logtoConfig.appId,
          postLogoutRedirectUri: getPostLogoutRedirectUri(),
          idToken,
        }),
      );
    })();
  }, [clearAllTokens, getIdToken, setSession]);

  useEffect(() => {
    const { nextSearch, shouldReauth } = stripReauthQuery(location.search);
    if (!shouldReauth) return;

    const nextUrl = `${location.pathname}${nextSearch ? `?${nextSearch}` : ''}${location.hash}`;
    navigate(nextUrl, { replace: true });

    if (!shouldRestartSignInAfterResumeFailure({
      shouldReauth,
      isAuthenticated,
      isSigningOut,
    })) {
      return;
    }

    clearLogtoSignInSession(logtoConfig.appId);
    startSignIn();
  }, [
    isAuthenticated,
    isSigningOut,
    location.hash,
    location.pathname,
    location.search,
    navigate,
    startSignIn,
  ]);

  const stage: AuthStage = resolveAuthStage({
    isSigningOut,
    hasError: Boolean(error),
    isAuthenticated,
    storeAuthed,
    tokenError,
    isCallbackRoute,
    hasCallbackParams,
    hasPersistedSession,
    signInStarted,
    staleSessionMs,
  });

  return {
    stage,
    errorMessage: error?.message ?? null,
    tokenFailReason,
    signIn: startSignIn,
    retryAccessToken: requestAccessToken,
    recoverFromTokenFailure,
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
