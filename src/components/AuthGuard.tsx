import { useCallback, useEffect, useState } from 'react';
import { LogtoProvider, UserScope, useHandleSignInCallback, useLogto, type LogtoConfig } from '@logto/react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AppLogo } from '@/components/AppLogo';
import { APP_NAME, ROUTES } from '@/constants';
import { BlockBar } from '@/features/chat/components/BlockBar';
import { useAuthStore } from '@/stores/auth';

const logtoResource = import.meta.env.VITE_LOGTO_RESOURCE?.trim();

const logtoConfig: LogtoConfig = {
  endpoint: import.meta.env.VITE_LOGTO_ENDPOINT ?? 'http://localhost:3001',
  appId: import.meta.env.VITE_LOGTO_APP_ID ?? 'logto-app-id',
  scopes: [UserScope.Email],
  ...(logtoResource ? { resources: [logtoResource] } : {}),
};

function InnerGuard() {
  const { isAuthenticated, isLoading, signIn, signOut, getAccessToken, error } = useLogto();
  const { setToken, setSignOutFn, isAuthenticated: storeAuthed } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [tokenError, setTokenError] = useState(false);
  const isCallbackRoute = location.pathname === '/callback';
  const redirectUri = import.meta.env.VITE_LOGTO_REDIRECT ?? window.location.origin + '/callback';
  const postLogoutRedirectUri = import.meta.env.VITE_LOGTO_POST_LOGOUT_REDIRECT ?? window.location.origin;

  useHandleSignInCallback();

  const handleToken = useCallback((token: string) => {
    setToken(token);
    setTokenError(false);
    setSignOutFn(() => {
      signOut(postLogoutRedirectUri);
    });
    if (isCallbackRoute) {
      navigate(ROUTES.PERSONA, { replace: true });
    }
  }, [isCallbackRoute, navigate, postLogoutRedirectUri, setSignOutFn, setToken, signOut]);

  const requestAccessToken = useCallback(() => {
    setTokenError(false);
    getAccessToken(logtoResource).then((token) => {
      if (token) {
        handleToken(token);
      } else {
        setTokenError(true);
      }
    }).catch(() => {
      setTokenError(true);
    });
  }, [getAccessToken, handleToken]);

  useEffect(() => {
    if (isAuthenticated && !storeAuthed) {
      requestAccessToken();
    }
  }, [isAuthenticated, storeAuthed, requestAccessToken]);

  useEffect(() => {
    if (isAuthenticated && storeAuthed && isCallbackRoute) {
      navigate(ROUTES.PERSONA, { replace: true });
    }
  }, [isAuthenticated, storeAuthed, isCallbackRoute, navigate]);

  const handleSignIn = () => {
    signIn(redirectUri);
  };

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-2 text-sm text-muted-foreground">
        <span>Loading authentication</span>
        <BlockBar />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-bold">Authentication failed</h1>
        <p className="max-w-md text-sm text-muted-foreground">{error.message}</p>
        <button
          onClick={handleSignIn}
          className="rounded bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Sign in again
        </button>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
        <AppLogo className="h-16 w-16" />
        <h1 className="text-xl font-bold">{APP_NAME}</h1>
        <button
          onClick={handleSignIn}
          className="rounded bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Sign in
        </button>
      </div>
    );
  }

  if (tokenError || !storeAuthed) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">Getting access token...</p>
        <button
          onClick={requestAccessToken}
          className="rounded bg-primary px-4 py-2 text-sm text-primary-foreground"
        >
          Retry
        </button>
      </div>
    );
  }

  if (isCallbackRoute) {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-2 text-sm text-muted-foreground">
        <span>Completing sign in</span>
        <BlockBar />
      </div>
    );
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
