import { useQuery } from '@tanstack/react-query';
import { knowledgeClient } from '@/services/knowledge-client';
import { preferLatestDocumentByFilename } from '@/lib/knowledge-document';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import type { KnowledgeSourceType } from '@/types/knowledge';

export function allKnowledgeDocumentsQueryKey(orgId: string | null) {
  return ['knowledge-documents', orgId, 'all'] as const;
}

export function knowledgeDocumentsQueryKey(orgId: string | null, sourceType: KnowledgeSourceType) {
  return ['knowledge-documents', orgId, sourceType] as const;
}

export function visibleKnowledgeDocumentsQueryKey(orgId: string | null) {
  return ['knowledge-documents', orgId, 'visible'] as const;
}

export function useAllKnowledgeDocuments() {
  const organizationId = useAppSelector(selectOrganizationId);

  return useQuery({
    queryKey: allKnowledgeDocumentsQueryKey(organizationId),
    queryFn: () => knowledgeClient.listDocuments(),
    enabled: Boolean(organizationId),
    staleTime: 30 * 1000,
  });
}

export function useVisibleKnowledgeDocuments() {
  const organizationId = useAppSelector(selectOrganizationId);

  return useQuery({
    queryKey: visibleKnowledgeDocumentsQueryKey(organizationId),
    queryFn: async () => preferLatestDocumentByFilename(await knowledgeClient.listDocuments()),
    enabled: Boolean(organizationId),
    refetchInterval: 5000,
  });
}

export function useKnowledgeDocuments(sourceType: KnowledgeSourceType) {
  const organizationId = useAppSelector(selectOrganizationId);

  return useQuery({
    queryKey: knowledgeDocumentsQueryKey(organizationId, sourceType),
    queryFn: async () => {
      const all = await knowledgeClient.listDocuments();
      return preferLatestDocumentByFilename(all.filter((doc) => doc.sourceType === sourceType));
    },
    enabled: Boolean(organizationId),
    refetchInterval: 5000,
  });
}
