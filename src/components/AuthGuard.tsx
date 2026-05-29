import { useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { LogtoProvider, LogtoConfig, useLogto } from '@logto/react';
import { useAuthStore } from '../stores/auth';
import { BlockBar } from '../features/chat/components/BlockBar';
import { ROUTES } from '../constants';

const logtoConfig: LogtoConfig = {
  endpoint: import.meta.env.VITE_LOGTO_ENDPOINT ?? 'http://localhost:3002',
  appId: import.meta.env.VITE_LOGTO_APP_ID ?? 'logto-app-id',
};

function InnerGuard() {
  const { isAuthenticated, isLoading, signIn, signOut, getAccessToken } = useLogto();
  const { setToken, setSignOutFn, isAuthenticated: storeAuthed } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (isAuthenticated && !storeAuthed) {
      getAccessToken().then((token) => {
        if (token) {
          setToken(token);
          setSignOutFn(() => {
            signOut(import.meta.env.VITE_LOGTO_REDIRECT ?? window.location.origin + '/callback');
          });
          if (location.pathname === '/callback') {
            navigate(ROUTES.PERSONA, { replace: true });
          }
        }
      }).catch(() => {});
    }
  }, [isAuthenticated, storeAuthed, getAccessToken, setToken, setSignOutFn, signOut, location.pathname, navigate]);

  useEffect(() => {
    if (!isAuthenticated && !isLoading) {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, isLoading, navigate]);

  const handleSignIn = () => {
    signIn(import.meta.env.VITE_LOGTO_REDIRECT ?? window.location.origin + '/callback');
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <BlockBar />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4">
        <h1 className="text-xl font-bold">Userbank</h1>
        <button
          onClick={handleSignIn}
          className="px-6 py-3 bg-bosch-blue text-white rounded text-sm font-medium hover:opacity-90"
        >
          Sign in
        </button>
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
