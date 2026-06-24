import { Navigate } from 'react-router-dom';
import { ROUTES } from '@/constants';
import { useCanAccessChatModelLab, useOrgFeatures } from '@/features/auth/hooks/useOrgFeatures';
import { LoadingSpinner } from '@/components/LoadingSpinner';

export function ChatModelLabRouteGuard({ children }: { children: React.ReactNode }) {
  const { isLoading } = useOrgFeatures();
  const canAccess = useCanAccessChatModelLab();

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  if (!canAccess) {
    return <Navigate to={ROUTES.PERSONA} replace />;
  }

  return <>{children}</>;
}
