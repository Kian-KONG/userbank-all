import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { ROUTES } from '@/constants';
import { authClient } from '@/features/auth/auth-client';
import {
  isDevAuthEnabled,
  warnOnDevAuthConfig,
} from '@/features/auth/dev-auth-config';
import {
  selectApiTokenFailReason,
  selectAuthView,
} from '@/features/auth/model/auth-selectors';
import { logtoObserved } from '@/features/auth/model/auth-slice';
import { hydrateApiToken, loadProfile } from '@/features/auth/model/auth-thunks';

export function useAuthSession() {
  const { data: session, isPending, refetch } = authClient.useSession();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const view = useAppSelector(selectAuthView);
  const tokenFailReason = useAppSelector(selectApiTokenFailReason);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const autoLoginAttempted = useRef(false);

  useEffect(() => {
    warnOnDevAuthConfig();
  }, []);

  useEffect(() => {
    if (isPending) return;
    dispatch(logtoObserved({
      phase: session ? 'authenticated' : 'anonymous',
      error: null,
      nowMs: Date.now(),
    }));
  }, [dispatch, isPending, session]);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await authClient.signIn.email({ email, password });
      if (result.error) {
        setFormError(result.error.message || 'invalid-credentials');
        return false;
      }
      await refetch();
      await dispatch(loadProfile());
      const token = await dispatch(hydrateApiToken({ force: true })).unwrap();
      if (!token) {
        return false;
      }
      navigate(ROUTES.PERSONA, { replace: true });
      return true;
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'invalid-credentials');
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [dispatch, navigate, refetch]);

  useEffect(() => {
    if (!isDevAuthEnabled || isPending || session || autoLoginAttempted.current) {
      return;
    }
    autoLoginAttempted.current = true;
    const email = import.meta.env.VITE_DEV_AUTH_DEFAULT_EMAIL?.trim() || 'dev@localhost';
    const password = import.meta.env.VITE_DEV_AUTH_DEFAULT_PASSWORD?.trim() || 'dev-password-change-me';
    void signInWithPassword(email, password);
  }, [isPending, session, signInWithPassword]);

  const stage = isPending || (isDevAuthEnabled && !session && !formError)
    ? 'loading'
    : tokenFailReason === 'missing-organization'
      ? 'missing-org'
      : view === 'ready'
        ? 'ready'
        : view === 'signed-out' || view === 'error'
          ? 'signed-out'
          : 'loading';

  return {
    stage,
    formError,
    submitting,
    signInWithPassword,
  };
}
