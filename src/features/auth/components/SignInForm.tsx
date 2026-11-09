import { FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { isDevAuthEnabled } from '@/features/auth/dev-auth-config';

interface Props {
  submittingAction: 'sign-in' | 'sign-up' | 'reset' | null;
  errorMessage: string | null;
  resetEmailSent?: boolean;
  onSubmit: (email: string, password: string) => Promise<boolean>;
  onSignUp?: (email: string, password: string) => Promise<boolean>;
  onRequestReset?: (email: string) => Promise<boolean>;
  onDismissNotice?: () => void;
}

export function SignInForm({
  submittingAction,
  errorMessage,
  resetEmailSent = false,
  onSubmit,
  onSignUp,
  onRequestReset,
  onDismissNotice,
}: Props) {
  const { t } = useTranslation();
  const busy = submittingAction !== null;
  const [view, setView] = useState<'sign-in' | 'forgot'>('sign-in');
  const [email, setEmail] = useState(
    isDevAuthEnabled
      ? (import.meta.env.VITE_DEV_AUTH_DEFAULT_EMAIL?.trim() || 'dev@localhost')
      : '',
  );
  const [password, setPassword] = useState(
    isDevAuthEnabled
      ? (import.meta.env.VITE_DEV_AUTH_DEFAULT_PASSWORD?.trim() || 'dev-password-change-me')
      : '',
  );

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (view === 'forgot') {
      void onRequestReset?.(email.trim());
      return;
    }
    void onSubmit(email.trim(), password);
  };

  const showForgot = view === 'forgot' && onRequestReset;

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3 text-left">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t('auth.email')}</span>
        <Input
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>
      {!showForgot && (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">{t('auth.password')}</span>
          <PasswordInput
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required={!showForgot}
          />
        </label>
      )}
      {showForgot && resetEmailSent && (
        <p className="text-sm text-muted-foreground">{t('auth.resetEmailSent')}</p>
      )}
      {errorMessage && (
        <p className="text-sm text-destructive">{errorMessage}</p>
      )}
      {showForgot ? (
        <>
          <button
            type="submit"
            disabled={busy || resetEmailSent}
            aria-busy={submittingAction === 'reset'}
            className="mt-1 rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow-sm transition hover:opacity-90 disabled:opacity-60"
          >
            {submittingAction === 'reset' ? t('auth.sendingResetEmail') : t('auth.sendResetEmail')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setView('sign-in');
              onDismissNotice?.();
            }}
            className="rounded-md border border-input bg-background px-6 py-3 text-sm font-medium shadow-sm transition hover:bg-accent disabled:opacity-60"
          >
            {t('auth.backToSignIn')}
          </button>
        </>
      ) : (
        <>
          <button
            type="submit"
            disabled={busy}
            aria-busy={submittingAction === 'sign-in'}
            className="mt-1 rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground shadow-sm transition hover:opacity-90 disabled:opacity-60"
          >
            {submittingAction === 'sign-in' ? t('auth.signingIn') : t('auth.signIn')}
          </button>
          {onSignUp && (
            <button
              type="button"
              disabled={busy}
              aria-busy={submittingAction === 'sign-up'}
              onClick={() => void onSignUp(email.trim(), password)}
              className="rounded-md border border-input bg-background px-6 py-3 text-sm font-medium shadow-sm transition hover:bg-accent disabled:opacity-60"
            >
              {submittingAction === 'sign-up' ? t('auth.signingUp') : t('auth.signUp')}
            </button>
          )}
          {onRequestReset && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setView('forgot');
                onDismissNotice?.();
              }}
              className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {t('auth.forgotPassword')}
            </button>
          )}
        </>
      )}
    </form>
  );
}
