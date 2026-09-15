import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getOrgQueryKeys, useOrgQueryKeys } from '@/hooks/useOrgQueryKeys';
import { apiClient } from '@/services/api-client';
import type { Conversation, ConversationMessage } from '@/types/chat';

function updateConversationList(
  current: Conversation[] | undefined,
  updater: (items: Conversation[]) => Conversation[],
): Conversation[] {
  return updater(current ?? []);
}

export function useConversationsQuery() {
  const queryKeys = useOrgQueryKeys();

  return useQuery({
    queryKey: queryKeys.conversations,
    queryFn: () => apiClient.listConversations(),
  });
}

export function useConversationMessagesQuery(id: string | undefined, enabled = true) {
  const queryKeys = useOrgQueryKeys();

  return useQuery({
    queryKey: id ? queryKeys.conversationMessages(id) : ['conversations', 'missing', 'messages'],
    queryFn: () => apiClient.getConversationMessages(id as string),
    enabled: Boolean(id) && enabled,
  });
}

export async function fetchConversationMessages(
  queryClient: ReturnType<typeof useQueryClient>,
  id: string,
  signal?: AbortSignal,
): Promise<ConversationMessage[]> {
  const queryKeys = getOrgQueryKeys();

  return queryClient.fetchQuery({
    queryKey: queryKeys.conversationMessages(id),
    queryFn: () => apiClient.getConversationMessages(id, signal),
    ...(signal ? { signal } : {}),
  });
}

export function patchConversationSummary(
  queryClient: ReturnType<typeof useQueryClient>,
  id: string,
  patch: Partial<Conversation>,
) {
  const queryKeys = getOrgQueryKeys();

  queryClient.setQueryData<Conversation[]>(queryKeys.conversations, (current) =>
    updateConversationList(current, (items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    ),
  );
}

export function upsertConversation(
  queryClient: ReturnType<typeof useQueryClient>,
  conversation: Conversation,
) {
  const queryKeys = getOrgQueryKeys();

  queryClient.setQueryData<Conversation[]>(queryKeys.conversations, (current) =>
    updateConversationList(current, (items) => {
      const index = items.findIndex((item) => item.id === conversation.id);
      if (index < 0) {
        return [conversation, ...items];
      }
      const next = [...items];
      next[index] = { ...next[index], ...conversation };
      next.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      return next;
    }),
  );
}

export function useDeleteConversationMutation() {
  const queryClient = useQueryClient();
  const queryKeys = useOrgQueryKeys();

  return useMutation({
    mutationFn: (id: string) => apiClient.deleteConversation(id),
    onSuccess: (_, id) => {
      queryClient.setQueryData<Conversation[]>(queryKeys.conversations, (current) =>
        updateConversationList(current, (items) => items.filter((item) => item.id !== id)),
      );
      queryClient.removeQueries({ queryKey: queryKeys.conversationMessages(id) });
    },
  });
}
