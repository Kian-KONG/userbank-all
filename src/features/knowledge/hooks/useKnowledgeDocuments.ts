import { useQuery } from '@tanstack/react-query';
import { knowledgeClient } from '@/services/knowledge-client';
import { useAuthStore } from '@/stores/auth';
import type { KnowledgeSourceType } from '@/types/knowledge';

export function knowledgeDocumentsQueryKey(orgId: string | null, sourceType: KnowledgeSourceType) {
  return ['knowledge-documents', orgId, sourceType] as const;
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
