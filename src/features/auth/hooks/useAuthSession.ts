import { useCallback, useEffect, useState } from 'react';
import { useHandleSignInCallback, useLogto } from '@logto/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants';
import { useAuthStore } from '@/stores/auth';
import {
  getPostLogoutRedirectUri,
  getRedirectUri,
  logtoResource,
} from '@/features/auth/logto-config';

export type AuthStage =
  | 'loading'
  | 'error'
  | 'signed-out'
  | 'token'
  | 'callback'
  | 'ready';

export function useAuthSession() {
  const { isAuthenticated, isLoading, signIn, signOut, getAccessToken, error } = useLogto();
  const { setToken, setSignOutFn, isAuthenticated: storeAuthed } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [tokenError, setTokenError] = useState(false);
  const isCallbackRoute = location.pathname === '/callback';

  useHandleSignInCallback();

  const handleToken = useCallback((token: string) => {
    setToken(token);
    setTokenError(false);
    setSignOutFn(() => () => {
      signOut(getPostLogoutRedirectUri());
    });

    if (isCallbackRoute) {
      navigate(ROUTES.PERSONA, { replace: true });
    }
  }, [isCallbackRoute, navigate, setSignOutFn, setToken, signOut]);

  const requestAccessToken = useCallback(() => {
    setTokenError(false);

    getAccessToken(logtoResource)
      .then((token) => {
        if (token) {
          handleToken(token);
          return;
        }

        setTokenError(true);
      })
      .catch(() => {
        setTokenError(true);
      });
  }, [getAccessToken, handleToken]);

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