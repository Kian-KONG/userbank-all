import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { store } from '@/app/store';
import { useAppSelector } from '@/app/hooks';
import { ROUTES } from '@/constants';
import { devLogin } from '@/features/auth/dev-auth-client';
import { warnOnDevAuthConfig } from '@/features/auth/dev-auth-config';
import { bindAuthGateway } from '@/features/auth/model/logto-gateway';
import { selectIsAuthenticated } from '@/features/auth/model/auth-selectors';
import { profileSet, sessionApplied } from '@/features/auth/model/auth-slice';
import {
  clearDevAuthSession,
  devSessionNeedsSubUpgrade,
  readDevAuthSession,
  writeDevAuthSession,
  type DevAuthSession,
} from '@/features/auth/dev-auth-session';

export type DevAuthStage = 'loading' | 'error' | 'ready';

function sessionFromStore(): DevAuthSession | null {
  const cached = readDevAuthSession();
  if (cached) {
    return cached;
  }

  const { apiToken: token, organizationId, profile } = store.getState().auth;
  if (!token || !organizationId) {
    return null;
  }

  return {
    accessToken: token,
    organizationId,
    email: profile?.email ?? 'dev@localhost',
    sub: profile?.sub ?? '',
  };
}

function applyDevSessionToStore(session: DevAuthSession): void {
  store.dispatch(sessionApplied({
    token: session.accessToken,
    organizationId: session.organizationId,
  }));
  store.dispatch(profileSet({
    sub: session.sub,
    name: null,
    username: null,
    email: session.email,
    picture: null,
  }));
}

export function useDevAuthSession() {
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const navigate = useNavigate();
  const [stage, setStage] = useState<DevAuthStage>(isAuthenticated ? 'ready' : 'loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const autoLoginAttempted = useRef(false);

  useEffect(() => {
    warnOnDevAuthConfig();
  }, []);

  useEffect(() => {
    bindAuthGateway({
      signIn: async () => undefined,
      getAccessToken: async () => store.getState().auth.apiToken ?? undefined,
      getIdToken: async () => undefined,
      getIdTokenClaims: async () => {
        const auth = store.getState().auth;
        return {
          sub: auth.profile?.sub,
          email: auth.profile?.email,
          organization_id: auth.organizationId,
        };
      },
      clearAllTokens: async () => {
        clearDevAuthSession();
      },
      endSession: () => {
        clearDevAuthSession();
      },
      acquireApiToken: async () => {
        const cached = readDevAuthSession();
        const session = await devLogin({
          email: cached?.email,
          orgId: cached?.organizationId,
        });
        writeDevAuthSession(session);
        applyDevSessionToStore(session);
        return { token: session.accessToken, organizationId: session.organizationId };
      },
    });
    return () => bindAuthGateway(null);
  }, []);

  const applySession = useCallback((session: DevAuthSession) => {
    writeDevAuthSession(session);
    applyDevSessionToStore(session);
    setStage('ready');
    setErrorMessage(null);
  }, []);

  const reissueStableDevSession = useCallback(async () => {
    clearDevAuthSession();
    const session = await devLogin();
    applySession(session);
    return session;
  }, [applySession]);

  const signIn = useCallback(() => {
    const run = async () => {
      setStage('loading');
      setErrorMessage(null);

      try {
        const session = await devLogin();
        applySession(session);
        navigate(ROUTES.PERSONA, { replace: true });
      } catch (error) {
        setStage('error');
        setErrorMessage(error instanceof Error ? error.message : 'Dev login failed');
      }
    };

    run().catch(() => {
      setStage('error');
      setErrorMessage('Dev login failed');
    });
  }, [applySession, navigate]);

  useEffect(() => {
    const bootstrap = async () => {
      const existing = sessionFromStore();
      if (existing && devSessionNeedsSubUpgrade(existing)) {
        try {
          await reissueStableDevSession();
        } catch (error) {
          setStage('error');
          setErrorMessage(error instanceof Error ? error.message : 'Dev login failed');
        }
        return;
      }

      if (isAuthenticated) {
        setStage('ready');
        return;
      }

      const cached = readDevAuthSession();
      if (cached) {
        applySession(cached);
        return;
      }

      if (autoLoginAttempted.current) {
        return;
      }
      autoLoginAttempted.current = true;
      signIn();
    };

    void bootstrap();
  }, [applySession, isAuthenticated, reissueStableDevSession, signIn]);

  return {
    stage,
    errorMessage,
    signIn,
  };
}
