import { useCallback, useEffect, useState } from 'react';
import { useHandleSignInCallback, useLogto } from '@logto/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { acquireApiAccessToken } from '@/features/auth/acquire-api-token';
import { setTokenRefresher } from '@/features/auth/fetch-with-auth';
import {
  getPostLogoutRedirectUri,
  getRedirectUri,
  warnOnLogtoConfigIssues,
} from '@/features/auth/logto-config';
import { ROUTES } from '@/constants';
import { useAuthStore } from '@/stores/auth';

export type AuthStage =
  | 'loading'
  | 'error'
  | 'signed-out'
  | 'token'
  | 'callback'
  | 'ready';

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
  const { setSession, setSignOutFn, isAuthenticated: storeAuthed } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [tokenError, setTokenError] = useState(false);
  const isCallbackRoute = location.pathname === '/callback';

  useHandleSignInCallback();

  useEffect(() => {
    warnOnLogtoConfigIssues();
  }, []);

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

  const handleToken = useCallback((token: string, organizationId?: string) => {
    setSession(token, organizationId ?? null);
    setTokenError(false);
    setSignOutFn(() => () => {
      signOut(getPostLogoutRedirectUri());
    });

    if (isCallbackRoute) {
      navigate(ROUTES.PERSONA, { replace: true });
    }
  }, [isCallbackRoute, navigate, setSession, setSignOutFn, signOut]);

  const requestAccessToken = useCallback(() => {
    const run = async () => {
      setTokenError(false);

      const result = await acquireApiAccessToken(getAccessToken, getIdTokenClaims);
      authDebug('api access token result', result);

      if (result.ok) {
        handleToken(result.token, result.organizationId);
        return;
      }

      setTokenError(true);
    };

    run().catch(() => {
      setTokenError(true);
    });
  }, [getAccessToken, getIdTokenClaims, handleToken]);

  useEffect(() => {
    if (isAuthenticated && !storeAuthed) {
      requestAccessToken();
    }
  }, [isAuthenticated, requestAccessToken, storeAuthed]);

  useEffect(() => {
    if (isAuthenticated && storeAuthed && isCallbackRoute) {
      navigate(ROUTES.PERSONA, { replace: true });
    }
  }, [isAuthenticated, isCallbackRoute, navigate, storeAuthed]);

  const stage: AuthStage = isLoading
    ? 'loading'
    : error
      ? 'error'
      : !isAuthenticated
        ? 'signed-out'
        : tokenError || !storeAuthed
          ? 'token'
          : isCallbackRoute
            ? 'callback'
            : 'ready';

  return {
    stage,
    errorMessage: error?.message ?? null,
    signIn: () => signIn(getRedirectUri()),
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
