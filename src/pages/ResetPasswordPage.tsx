import { FormEvent, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthStatusScreen } from '@/features/auth/components/AuthStatusScreen';
import { authClient } from '@/features/auth/auth-client';
import { mapAuthFormError } from '@/features/auth/email-allowlist';
import { BrandLoader } from '@/components/BrandLoader';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import { ROUTES } from '@/constants';

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token')?.trim() || '';
  const tokenError = params.get('error');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(
    tokenError || !token ? 'resetInvalidToken' : null,
  );

  const invalid = useMemo(() => Boolean(tokenError) || !token, [token, tokenError]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (invalid) return;
    if (password !== confirmPassword) {
      setErrorKey('resetMismatch');
      return;
    }
    setSubmitting(true);
    setErrorKey(null);
    void authClient.resetPassword({
      newPassword: password,
      token,
    }).then((result) => {
      if (result.error) {
        setErrorKey(mapAuthFormError(result.error));
        return;
      }
      setDone(true);
    }).catch((error: unknown) => {
      setErrorKey(mapAuthFormError({
        message: error instanceof Error ? error.message : null,
      }));
    }).finally(() => {
      setSubmitting(false);
    });
  };

  if (done) {
    return (
      <AuthStatusScreen
        showLogo
        title={t('auth.resetUpdatedTitle')}
        message={t('auth.resetUpdatedMessage')}
        actionLabel={t('auth.signIn')}
        onAction={() => navigate(ROUTES.PERSONA, { replace: true })}
      />
    );
  }

  return (
    <AuthStatusScreen showLogo title={t('auth.resetTitle')}>
      {invalid ? (
        <p className="max-w-sm text-sm text-destructive">{t('auth.resetInvalidToken')}</p>
      ) : (
        <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4 text-left">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('auth.resetPassword')}</span>
            <PasswordInput
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
              className="h-11 rounded-[10px]"
            />
            <p className="text-xs text-muted-foreground">{t('auth.resetHint')}</p>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('auth.resetConfirm')}</span>
            <PasswordInput
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={8}
              required
              className="h-11 rounded-[10px]"
            />
          </label>
          {errorKey && (
            <p className="text-sm text-destructive">{t(`auth.${errorKey}`)}</p>
          )}
          <Button
            type="submit"
            disabled={submitting}
            className="mt-1 h-11 w-full rounded-[10px] text-sm"
          >
            {submitting && <BrandLoader size="sm" />}
            {submitting ? t('auth.resettingPassword') : t('auth.resetSave')}
          </Button>
        </form>
      )}
    </AuthStatusScreen>
  );
}
