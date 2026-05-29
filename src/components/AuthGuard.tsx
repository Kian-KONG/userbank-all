import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { useAuthStore } from '../stores/auth';
import { BlockBar } from '../features/chat/components/BlockBar';

export function AuthGuard() {
  const { loading, error, initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <BlockBar />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 text-center">
        <p className="text-destructive font-semibold">Authentication failed</p>
        <p className="text-muted max-w-md">{error}</p>
        <button
          onClick={() => initAuth()}
          className="px-4 py-2 bg-bosch-blue text-white rounded"
        >
          Retry
        </button>
      </div>
    );
  }

  return <Outlet />;
}
