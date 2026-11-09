import { FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { isDevAuthEnabled } from '@/features/auth/dev-auth-config';

interface Props {
  submittingAction: 'sign-in' | 'sign-up' | null;
  errorMessage: string | null;
  onSubmit: (email: string, password: string) => Promise<boolean>;
  onSignUp?: (email: string, password: string) => Promise<boolean>;
}

export function SignInForm({ submittingAction, errorMessage, onSubmit, onSignUp }: Props) {
  const { t } = useTranslation();
  const busy = submittingAction !== null;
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
    void onSubmit(email.trim(), password);
  };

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
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">{t('auth.password')}</span>
        <PasswordInput
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      <p className="text-xs text-muted-foreground">{t('auth.emailHint')}</p>
      {errorMessage && (
        <p className="text-sm text-destructive">{errorMessage}</p>
      )}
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
    </form>
  );
}
