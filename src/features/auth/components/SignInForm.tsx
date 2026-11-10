import { FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandLoader } from '@/components/BrandLoader';
import { Button } from '@/components/ui/button';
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
    <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4 text-left">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-foreground">{t('auth.email')}</span>
        <Input
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
          className="h-11 rounded-[10px]"
        />
      </label>
      {!showForgot && (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-foreground">{t('auth.password')}</span>
          <PasswordInput
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required={!showForgot}
            className="h-11 rounded-[10px]"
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
          <Button
            type="submit"
            disabled={busy || resetEmailSent}
            aria-busy={submittingAction === 'reset'}
            className="mt-1 h-11 w-full rounded-[10px] text-sm"
          >
            {submittingAction === 'reset' && <BrandLoader size="sm" />}
            {submittingAction === 'reset' ? t('auth.sendingResetEmail') : t('auth.sendResetEmail')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setView('sign-in');
              onDismissNotice?.();
            }}
            className="h-11 w-full rounded-[10px] text-sm"
          >
            {t('auth.backToSignIn')}
          </Button>
        </>
      ) : (
        <>
          <Button
            type="submit"
            disabled={busy}
            aria-busy={submittingAction === 'sign-in'}
            className="mt-1 h-11 w-full rounded-[10px] text-sm"
          >
            {submittingAction === 'sign-in' && <BrandLoader size="sm" />}
            {submittingAction === 'sign-in' ? t('auth.signingIn') : t('auth.signIn')}
          </Button>
          {onSignUp && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              aria-busy={submittingAction === 'sign-up'}
              onClick={() => void onSignUp(email.trim(), password)}
              className="h-11 w-full rounded-[10px] text-sm"
            >
              {submittingAction === 'sign-up' && <BrandLoader size="sm" />}
              {submittingAction === 'sign-up' ? t('auth.signingUp') : t('auth.signUp')}
            </Button>
          )}
          {onRequestReset && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setView('forgot');
                onDismissNotice?.();
              }}
              className="pt-1 text-center text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {t('auth.forgotPassword')}
            </button>
          )}
        </>
      )}
    </form>
  );
}
