import { useQuery } from '@tanstack/react-query';
import { meClient } from '@/services/me-client';
import { useAuthStore } from '@/stores/auth';

export function useOrgFeatures() {
  const organizationId = useAuthStore((state) => state.organizationId);

  return useQuery({
    queryKey: ['org-features', organizationId] as const,
    queryFn: () => meClient.getMe(),
    enabled: Boolean(organizationId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useKnowledgeLibraryEnabled(): boolean {
  const { data } = useOrgFeatures();
  return data?.features.knowledgeLibrary ?? true;
}
