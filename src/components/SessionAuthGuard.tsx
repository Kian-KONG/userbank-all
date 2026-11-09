import { Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthStatusScreen } from '@/features/auth/components/AuthStatusScreen';
import { SignInForm } from '@/features/auth/components/SignInForm';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';

export function SessionAuthGuard() {
  const { t } = useTranslation();
  const { stage, formError, submittingAction, signInWithPassword, signUpWithPassword } = useAuthSession();

  if (stage === 'loading') {
    return <AuthStatusScreen message={t('auth.loading')} loading />;
  }

  if (stage === 'missing-org') {
    return (
      <AuthStatusScreen
        title={t('auth.failedTitle')}
        message={t('auth.tokenMissingOrg')}
      />
    );
  }

  if (stage === 'signed-out') {
    return (
      <AuthStatusScreen showLogo>
        <SignInForm
          submittingAction={submittingAction}
          errorMessage={formError ? t(`auth.${formError}`) : null}
          onSubmit={signInWithPassword}
          onSignUp={signUpWithPassword}
        />
      </AuthStatusScreen>
    );
  }

  return <Outlet />;
}
