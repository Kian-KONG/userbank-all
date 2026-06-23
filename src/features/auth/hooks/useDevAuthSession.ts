import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/constants';
import { devLogin } from '@/features/auth/dev-auth-client';
import { warnOnDevAuthConfig } from '@/features/auth/dev-auth-config';
import { setTokenRefresher } from '@/features/auth/fetch-with-auth';
import {
  clearDevAuthSession,
  devSessionNeedsSubUpgrade,
  readDevAuthSession,
  writeDevAuthSession,
  type DevAuthSession,
} from '@/features/auth/dev-auth-session';
import { useAuthStore } from '@/stores/auth';

export type DevAuthStage = 'loading' | 'error' | 'ready';

function sessionFromStore(): DevAuthSession | null {
  const cached = readDevAuthSession();
  if (cached) {
    return cached;
  }

  const { token, organizationId, profile } = useAuthStore.getState();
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

export function useDevAuthSession() {
  const { setSession, setSignOutFn, isAuthenticated } = useAuthStore();
  const navigate = useNavigate();
  const [stage, setStage] = useState<DevAuthStage>(isAuthenticated ? 'ready' : 'loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const autoLoginAttempted = useRef(false);

  useEffect(() => {
    warnOnDevAuthConfig();
  }, []);

  const applySession = useCallback((session: DevAuthSession) => {
    setSession(session.accessToken, session.organizationId);
    useAuthStore.getState().setProfile({
      sub: session.sub,
      name: null,
      username: null,
      email: session.email,
      picture: null,
    });
    setSignOutFn(() => () => {
      clearDevAuthSession();
    });
    setStage('ready');
    setErrorMessage(null);
  }, [setSession, setSignOutFn]);

  const reissueStableDevSession = useCallback(async () => {
    clearDevAuthSession();
    const session = await devLogin();
    writeDevAuthSession(session);
    applySession(session);
    return session;
  }, [applySession]);

  useEffect(() => {
    setTokenRefresher(async () => {
      try {
        const cached = readDevAuthSession();
        const session = await devLogin({
          email: cached?.email,
          orgId: cached?.organizationId,
        });
        writeDevAuthSession(session);
        setSession(session.accessToken, session.organizationId);
        useAuthStore.getState().setProfile({
          sub: session.sub,
          name: null,
          username: null,
          email: session.email,
          picture: null,
        });
        return session.accessToken;
      } catch {
        return null;
      }
    });

    return () => setTokenRefresher(null);
  }, [setSession]);

  const signIn = useCallback(() => {
    const run = async () => {
      setStage('loading');
      setErrorMessage(null);

      try {
        const session = await devLogin();
        writeDevAuthSession(session);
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
