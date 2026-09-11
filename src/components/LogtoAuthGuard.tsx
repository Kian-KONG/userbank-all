import { LogtoProvider } from '@logto/react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router-dom';
import { AuthStatusScreen } from '@/features/auth/components/AuthStatusScreen';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { logtoConfig } from '@/features/auth/logto-config';
import type { AuthView } from '@/features/auth/model/types';

function InnerGuard() {
  const { t } = useTranslation();
  const {
    stage,
    errorMessage,
    tokenFailReason,
    signIn,
    retryAccessToken,
    recoverFromTokenFailure,
  } = useAuthSession();

  const tokenMessage =
    tokenFailReason === 'missing-organization'
      ? t('auth.tokenMissingOrg')
      : tokenFailReason === 'missing-resource'
        ? t('auth.tokenMissingResource')
        : t('auth.tokenUnavailable');
  const needsFreshSignIn =
    tokenFailReason === 'token-unavailable' || tokenFailReason === 'missing-organization';

  const screens: Record<AuthView, ReactNode> = {
    loading: <AuthStatusScreen message={t('auth.loading')} loading />,
    redirecting: <AuthStatusScreen message={t('auth.startingSignIn')} loading />,
    error: (
      <AuthStatusScreen
        title={t('auth.failedTitle')}
        message={errorMessage ?? t('auth.failedMessage')}
        actionLabel={t('auth.signInAgain')}
        onAction={signIn}
      />
    ),
    'signed-out': <AuthStatusScreen showLogo actionLabel={t('auth.signIn')} onAction={signIn} />,
    token: tokenFailReason
      ? (
        <AuthStatusScreen
          message={tokenMessage}
          actionLabel={needsFreshSignIn ? t('auth.signInAgain') : t('auth.retry')}
          onAction={needsFreshSignIn ? recoverFromTokenFailure : retryAccessToken}
        />
      )
      : <AuthStatusScreen message={t('auth.gettingToken')} loading />,
    callback: <AuthStatusScreen message={t('auth.completingSignIn')} loading />,
    ready: <Outlet />,
  };

  return screens[stage];
}

export function LogtoRuntime({ children }: { children: ReactNode }) {
  return (
    <LogtoProvider config={logtoConfig} unstable_enableCache>
      {children}
    </LogtoProvider>
  );
}

export function LogtoAuthGuard() {
  return <InnerGuard />;
}
