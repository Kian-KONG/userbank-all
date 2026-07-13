import { useQuery } from '@tanstack/react-query';
import { knowledgeClient } from '@/services/knowledge-client';
import { useAuthStore } from '@/stores/auth';
import type { KnowledgeSourceType } from '@/types/knowledge';

export function allKnowledgeDocumentsQueryKey(orgId: string | null) {
  return ['knowledge-documents', orgId, 'all'] as const;
}

export function knowledgeDocumentsQueryKey(orgId: string | null, sourceType: KnowledgeSourceType) {
  return ['knowledge-documents', orgId, sourceType] as const;
}

export function useAllKnowledgeDocuments() {
  const organizationId = useAuthStore((state) => state.organizationId);

  return useQuery({
    queryKey: allKnowledgeDocumentsQueryKey(organizationId),
    queryFn: () => knowledgeClient.listDocuments(),
    enabled: Boolean(organizationId),
    staleTime: 30 * 1000,
  });
}

export function useKnowledgeDocuments(sourceType: KnowledgeSourceType) {
  const organizationId = useAuthStore((state) => state.organizationId);

  return useQuery({
    queryKey: knowledgeDocumentsQueryKey(organizationId, sourceType),
    queryFn: async () => {
      const all = await knowledgeClient.listDocuments();
      return all.filter((doc) => doc.sourceType === sourceType);
    },
    enabled: Boolean(organizationId),
    refetchInterval: 5000,
  });
}
