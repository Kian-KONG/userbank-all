import { LogtoProvider } from '@logto/react';
import { Outlet } from 'react-router-dom';
import { AuthStatusScreen } from '@/features/auth/components/AuthStatusScreen';
import { logtoConfig } from '@/features/auth/logto-config';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';

function InnerGuard() {
  const { stage, errorMessage, signIn, retryAccessToken } = useAuthSession();

  if (stage === 'loading') {
    return <AuthStatusScreen message="Loading authentication" loading />;
  }

  if (stage === 'error') {
    return (
      <AuthStatusScreen
        title="Authentication failed"
        message={errorMessage ?? 'Authentication could not be completed.'}
        actionLabel="Sign in again"
        onAction={signIn}
      />
    );
  }

  if (stage === 'signed-out') {
    return <AuthStatusScreen showLogo actionLabel="Sign in" onAction={signIn} />;
  }

  if (stage === 'token') {
    return (
      <AuthStatusScreen
        message="Getting access token..."
        actionLabel="Retry"
        onAction={retryAccessToken}
      />
    );
  }

  if (stage === 'callback') {
    return <AuthStatusScreen message="Completing sign in" loading />;
  }

  return <Outlet />;
}

export function AuthGuard() {
  return (
    <LogtoProvider config={logtoConfig}>
      <InnerGuard />
    </LogtoProvider>
  );
}
