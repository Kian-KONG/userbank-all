import { Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppDispatch } from '@/app/hooks';
import { AuthStatusScreen } from '@/features/auth/components/AuthStatusScreen';
import { SignInForm } from '@/features/auth/components/SignInForm';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useHydrateOrgList } from '@/features/auth/hooks/useOrgFeatures';
import { logout } from '@/features/auth/model/auth-thunks';

export function SessionAuthGuard() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  // Single app-level org-list hydration; feature hooks only read the cache.
  useHydrateOrgList();
  const {
    stage,
    formError,
    resetEmailSent,
    submittingAction,
    signInWithPassword,
    signUpWithPassword,
    requestPasswordReset,
    dismissAuthNotice,
  } = useAuthSession();

  if (stage === 'loading') {
    return <AuthStatusScreen message={t('auth.loading')} loading />;
  }

  if (stage === 'missing-org') {
    return (
      <AuthStatusScreen
        showLogo
        title={t('auth.noOrgTitle')}
        message={t('auth.tokenMissingOrg')}
        actionLabel={t('user.logout')}
        onAction={() => { void dispatch(logout()); }}
      />
    );
  }

  if (stage === 'signed-out') {
    return (
      <AuthStatusScreen showLogo>
        <SignInForm
          submittingAction={submittingAction}
          errorMessage={formError ? t(`auth.${formError}`) : null}
          resetEmailSent={resetEmailSent}
          onSubmit={signInWithPassword}
          onSignUp={signUpWithPassword}
          onRequestReset={requestPasswordReset}
          onDismissNotice={dismissAuthNotice}
        />
      </AuthStatusScreen>
    );
  }

  return <Outlet />;
}
