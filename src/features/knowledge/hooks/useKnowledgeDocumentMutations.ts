import { useMutation, useQueryClient } from '@tanstack/react-query';
import { knowledgeClient } from '@/services/knowledge-client';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import type { KnowledgeSourceType } from '@/types/knowledge';
import { knowledgeDocumentsQueryKey } from './useKnowledgeDocuments';

export function useKnowledgeDocumentMutations(sourceType: KnowledgeSourceType) {
  const queryClient = useQueryClient();
  const organizationId = useAppSelector(selectOrganizationId);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: knowledgeDocumentsQueryKey(organizationId, sourceType) });
    queryClient.invalidateQueries({ queryKey: ['knowledge-documents', organizationId] });
  };

  const deleteMutation = useMutation({
    mutationFn: (id: string) => knowledgeClient.deleteDocument(id),
    onSuccess: invalidate,
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => knowledgeClient.cancelDocument(id),
    onSuccess: invalidate,
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => knowledgeClient.retryDocument(id),
    onSuccess: invalidate,
  });

  return { deleteMutation, cancelMutation, retryMutation, invalidate };
}
