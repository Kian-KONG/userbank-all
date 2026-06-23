import { useQuery } from '@tanstack/react-query';
import { knowledgeClient } from '@/services/knowledge-client';
import type { KnowledgeSourceType } from '@/types/knowledge';

export function knowledgeDocumentsQueryKey(sourceType: KnowledgeSourceType) {
  return ['knowledge-documents', sourceType] as const;
}

export function useKnowledgeDocuments(sourceType: KnowledgeSourceType) {
  return useQuery({
    queryKey: knowledgeDocumentsQueryKey(sourceType),
    queryFn: async () => {
      const all = await knowledgeClient.listDocuments();
      return all.filter((doc) => doc.sourceType === sourceType);
    },
    refetchInterval: 5000,
  });
}
