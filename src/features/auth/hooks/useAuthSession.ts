import { useCallback, useEffect } from 'react';
import { useHandleSignInCallback, useLogto } from '@logto/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { store } from '@/app/store';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { ROUTES } from '@/constants';
import {
  locationObserved,
  logtoObserved,
  signInReleased,
  signInRequested,
} from '@/features/auth/model/auth-slice';
import {
  selectApiTokenFailReason,
  selectAuthKind,
  selectAuthView,
  selectLogtoError,
} from '@/features/auth/model/auth-selectors';
import { bindAuthGateway } from '@/features/auth/model/logto-gateway';
import { decideReauth } from '@/features/auth/model/select-reauth';
import { hydrateApiToken, logout } from '@/features/auth/model/auth-thunks';
import type { AuthStage } from '@/features/auth/model/types';
import {
  clearLogtoSignInSession,
  getPostLogoutRedirectUri,
  getRedirectUri,
  logtoConfig,
  prefetchLogtoDiscovery,
  warnOnLogtoConfigIssues,
} from '@/features/auth/logto-config';
import { stripReauthQuery } from '@/features/auth/logto-reauth';
import {
  hasOidcCallbackParams,
  hasPersistedLogtoIdToken,
  isLogtoCallbackLocation,
} from '@/features/auth/logto-session';
import { buildLogtoEndSessionUrl } from '@/features/auth/logto-sign-out';

export type { AuthStage };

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
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const view = useAppSelector(selectAuthView);
  const kind = useAppSelector(selectAuthKind);
  const errorMessage = useAppSelector(selectLogtoError);
  const tokenFailReason = useAppSelector(selectApiTokenFailReason);

  useHandleSignInCallback();

  useEffect(() => {
    warnOnLogtoConfigIssues();
    prefetchLogtoDiscovery();
  }, []);

  useEffect(() => {
    bindAuthGateway({
      signIn,
      getAccessToken,
      getIdToken: async () => (await getIdToken()) ?? undefined,
      getIdTokenClaims,
      clearAllTokens,
      endSession: async () => {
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
      },
    });
    return () => bindAuthGateway(null);
  }, [clearAllTokens, getAccessToken, getIdToken, getIdTokenClaims, signIn]);

  useEffect(() => {
    dispatch(locationObserved({
      routeKind: isLogtoCallbackLocation(location.pathname, location.search) ? 'callback' : 'app',
      hasCallbackParams: hasOidcCallbackParams(location.search),
      hasPersistedSession: hasPersistedLogtoIdToken(logtoConfig.appId),
      nowMs: Date.now(),
    }));
  }, [dispatch, location.pathname, location.search]);

  useEffect(() => {
    dispatch(logtoObserved({
      phase: isAuthenticated ? 'authenticated' : 'anonymous',
      error: error?.message ?? null,
      nowMs: Date.now(),
    }));
  }, [dispatch, error?.message, isAuthenticated]);

  useEffect(() => {
    if (kind !== 'live-callback') {
      return;
    }
    navigate(ROUTES.PERSONA, { replace: true });
  }, [kind, navigate]);

  const startSignIn = useCallback(() => {
    dispatch(signInRequested());
    if (isAuthenticated) {
      dispatch(signInReleased());
      return;
    }
    void signIn(getRedirectUri()).catch(() => {
      dispatch(signInReleased());
    });
  }, [dispatch, isAuthenticated, signIn]);

  useEffect(() => {
    const { nextSearch, shouldReauth } = stripReauthQuery(location.search);
    const decision = decideReauth(store.getState().auth, shouldReauth);
    if (!shouldReauth) {
      return;
    }
    const nextUrl = `${location.pathname}${nextSearch ? `?${nextSearch}` : ''}${location.hash}`;
    navigate(nextUrl, { replace: true });
    if (decision !== 'restart-sign-in') {
      return;
    }
    clearLogtoSignInSession(logtoConfig.appId);
    startSignIn();
  }, [location.hash, location.pathname, location.search, navigate, startSignIn]);

  return {
    stage: view,
    errorMessage,
    tokenFailReason,
    signIn: startSignIn,
    retryAccessToken: () => {
      void dispatch(hydrateApiToken({ force: true }));
    },
    recoverFromTokenFailure: () => {
      void dispatch(logout());
    },
  };
}
