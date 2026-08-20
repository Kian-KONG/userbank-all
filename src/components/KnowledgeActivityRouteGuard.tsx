import { Navigate } from 'react-router-dom';
import { ROUTES } from '@/constants';
import { useCanManageOrgKnowledge, useOrgFeatures } from '@/features/auth/hooks/useOrgFeatures';
import { LoadingSpinner } from '@/components/LoadingSpinner';

export function KnowledgeActivityRouteGuard({ children }: { children: React.ReactNode }) {
  const { isLoading } = useOrgFeatures();
  const canManage = useCanManageOrgKnowledge();

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  if (!canManage) {
    return <Navigate to={ROUTES.KNOWLEDGE_IMAGE} replace />;
  }

  return <>{children}</>;
}
