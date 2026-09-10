import { LogtoProvider } from '@logto/react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router-dom';
import { AuthStatusScreen } from '@/features/auth/components/AuthStatusScreen';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { logtoConfig } from '@/features/auth/logto-config';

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

  if (stage === 'loading') {
    return <AuthStatusScreen message={t('auth.loading')} loading />;
  }

  if (stage === 'redirecting') {
    return <AuthStatusScreen message={t('auth.startingSignIn')} loading />;
  }

  if (stage === 'error') {
    return (
      <AuthStatusScreen
        title={t('auth.failedTitle')}
        message={errorMessage ?? t('auth.failedMessage')}
        actionLabel={t('auth.signInAgain')}
        onAction={signIn}
      />
    );
  }

  if (stage === 'signed-out') {
    return <AuthStatusScreen showLogo actionLabel={t('auth.signIn')} onAction={signIn} />;
  }

  if (stage === 'token') {
    if (!tokenFailReason) {
      return <AuthStatusScreen message={t('auth.gettingToken')} loading />;
    }

    const tokenMessage =
      tokenFailReason === 'missing-organization'
        ? t('auth.tokenMissingOrg')
        : tokenFailReason === 'missing-resource'
          ? t('auth.tokenMissingResource')
          : t('auth.tokenUnavailable');
    // Retry cannot fix a grant that never included the API resource scope.
    // Sign out clears the stuck Logto session so Sign in can request scopes again.
    const needsFreshSignIn =
      tokenFailReason === 'token-unavailable' || tokenFailReason === 'missing-organization';
    return (
      <AuthStatusScreen
        message={tokenMessage}
        actionLabel={needsFreshSignIn ? t('auth.signInAgain') : t('auth.retry')}
        onAction={needsFreshSignIn ? recoverFromTokenFailure : retryAccessToken}
      />
    );
  }

  if (stage === 'callback') {
    return <AuthStatusScreen message={t('auth.completingSignIn')} loading />;
  }

  return <Outlet />;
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
