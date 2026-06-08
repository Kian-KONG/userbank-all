import { Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthStatusScreen } from '@/features/auth/components/AuthStatusScreen';
import { useDevAuthSession } from '@/features/auth/hooks/useDevAuthSession';

export function DevAuthGuard() {
  const { t } = useTranslation();
  const { stage, errorMessage, signIn } = useDevAuthSession();

  if (stage === 'loading') {
    return <AuthStatusScreen message={t('auth.devSigningIn')} loading />;
  }

  if (stage === 'error') {
    return (
      <AuthStatusScreen
        title={t('auth.failedTitle')}
        message={errorMessage ?? t('auth.devFailedMessage')}
        actionLabel={t('auth.retry')}
        onAction={signIn}
      />
    );
  }

  return <Outlet />;
}
