import { api } from '@/app/api';
import { wrapMutation } from '@/app/query-compat';
import { useAppDispatch } from '@/app/hooks';
import type { KnowledgeSourceType } from '@/types/knowledge';

export function useKnowledgeDocumentMutations(_sourceType: KnowledgeSourceType) {
  const dispatch = useAppDispatch();
  const [deleteTrigger, deleteResult] = api.useDeleteKnowledgeDocumentMutation();
  const [cancelTrigger, cancelResult] = api.useCancelKnowledgeDocumentMutation();
  const [retryTrigger, retryResult] = api.useRetryKnowledgeDocumentMutation();

  const invalidate = () => {
    dispatch(api.util.invalidateTags(['KnowledgeDocuments', 'KnowledgeDocument']));
  };

  return {
    deleteMutation: wrapMutation(deleteTrigger, deleteResult),
    cancelMutation: wrapMutation(cancelTrigger, cancelResult),
    retryMutation: wrapMutation(retryTrigger, retryResult),
    invalidate,
  };
}
