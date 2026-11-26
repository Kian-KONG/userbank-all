import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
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
import { hydrateApiToken } from '@/features/auth/model/auth-thunks';
import { ROUTES } from '@/constants';
import {
  mapAuthFormError,
  type AuthFormError,
} from '@/features/auth/email-allowlist';

export function useAuthSession() {
  const { data: session, isPending } = authClient.useSession();
  const dispatch = useAppDispatch();
  const view = useAppSelector(selectAuthView);
  const tokenFailReason = useAppSelector(selectApiTokenFailReason);
  const [formError, setFormError] = useState<AuthFormError | null>(null);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<'sign-in' | 'sign-up' | 'reset' | null>(null);
  const autoLoginAttempted = useRef(false);
  const sessionUserId = session?.user?.id ?? null;

  useEffect(() => {
    warnOnDevAuthConfig();
  }, []);

  useEffect(() => {
    if (isPending && !sessionUserId) return;
    dispatch(logtoObserved({
      phase: sessionUserId ? 'authenticated' : 'anonymous',
      error: null,
      nowMs: Date.now(),
    }));
  }, [dispatch, isPending, sessionUserId]);

  const completeSession = useCallback(async () => {
    const token = await dispatch(hydrateApiToken({ force: false })).unwrap();
    return Boolean(token);
  }, [dispatch]);

  const dismissAuthNotice = useCallback(() => {
    setFormError(null);
    setResetEmailSent(false);
  }, []);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    setSubmittingAction('sign-in');
    setFormError(null);
    setResetEmailSent(false);
    try {
      const result = await authClient.signIn.email({ email, password });
      if (result.error) {
        setFormError(mapAuthFormError(result.error));
        return false;
      }
      return await completeSession();
    } catch (error) {
      setFormError(mapAuthFormError({
        message: error instanceof Error ? error.message : null,
      }));
      return false;
    } finally {
      setSubmittingAction(null);
    }
  }, [completeSession]);

  const requestPasswordReset = useCallback(async (email: string) => {
    setSubmittingAction('reset');
    setFormError(null);
    setResetEmailSent(false);
    try {
      const result = await authClient.requestPasswordReset({
        email,
        redirectTo: `${window.location.origin}${ROUTES.RESET_PASSWORD}`,
      });
      if (result.error) {
        setFormError(mapAuthFormError(result.error));
        return false;
      }
      setResetEmailSent(true);
      return true;
    } catch (error) {
      setFormError(mapAuthFormError({
        message: error instanceof Error ? error.message : null,
      }));
      return false;
    } finally {
      setSubmittingAction(null);
    }
  }, []);

  const signUpWithPassword = useCallback(async (email: string, password: string) => {
    setSubmittingAction('sign-up');
    setFormError(null);
    setResetEmailSent(false);
    try {
      const result = await authClient.signUp.email({
        email,
        password,
        name: email.split('@')[0] || email,
      });
      if (result.error) {
        setFormError(mapAuthFormError(result.error));
        return false;
      }
      return await completeSession();
    } catch (error) {
      setFormError(mapAuthFormError({
        message: error instanceof Error ? error.message : null,
      }));
      return false;
    } finally {
      setSubmittingAction(null);
    }
  }, [completeSession]);

  useEffect(() => {
    if (!isDevAuthEnabled || isPending || session || autoLoginAttempted.current) {
      return;
    }
    autoLoginAttempted.current = true;
    const email = import.meta.env.VITE_DEV_AUTH_DEFAULT_EMAIL?.trim() || 'dev@localhost';
    const password = import.meta.env.VITE_DEV_AUTH_DEFAULT_PASSWORD?.trim() || 'dev-password-change-me';
    void signInWithPassword(email, password);
  }, [isPending, session, signInWithPassword]);

  const stage = (isPending && !sessionUserId) || (isDevAuthEnabled && !session && !formError)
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
    resetEmailSent,
    submittingAction,
    signInWithPassword,
    signUpWithPassword,
    requestPasswordReset,
    dismissAuthNotice,
  };
}
