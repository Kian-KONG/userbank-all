import { Navigate } from 'react-router-dom';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ROUTES } from '@/constants';
import { useOrgFeatures } from '@/features/auth/hooks/useOrgFeatures';

export function KnowledgeRouteGuard({ children }: { children: React.ReactNode }) {
  const { data, isPending } = useOrgFeatures();

  if (isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  if (!data?.features.knowledgeLibrary) {
    return <Navigate to={ROUTES.PERSONA} replace />;
  }

  return children;
}
