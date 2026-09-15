import { api } from '@/app/api';
import { wrapMutation, wrapQuery } from '@/app/query-compat';
import { store } from '@/app/store';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import type { Conversation, ConversationMessage } from '@/types/chat';

function orgCacheKey(organizationId = store.getState().auth.organizationId): string {
  return organizationId ?? 'anonymous';
}

export function useConversationsQuery() {
  const organizationId = useAppSelector(selectOrganizationId);
  return wrapQuery(api.useListConversationsQuery(orgCacheKey(organizationId)));
}

export function useConversationMessagesQuery(id: string | undefined, enabled = true) {
  const organizationId = useAppSelector(selectOrganizationId);
  return wrapQuery(api.useGetConversationMessagesQuery(
    { orgId: orgCacheKey(organizationId), id: id ?? '' },
    { skip: !id || !enabled },
  ));
}

export async function fetchConversationMessages(
  id: string,
  signal?: AbortSignal,
): Promise<ConversationMessage[]> {
  const request = store.dispatch(
    api.endpoints.getConversationMessages.initiate({ orgId: orgCacheKey(), id }),
  );
  const abort = () => request.abort();
  signal?.addEventListener('abort', abort);
  try {
    return await request.unwrap();
  } finally {
    signal?.removeEventListener('abort', abort);
    request.unsubscribe();
  }
}

export function selectCachedConversationMessages(id: string): ConversationMessage[] | undefined {
  return api.endpoints.getConversationMessages.select({
    orgId: orgCacheKey(),
    id,
  })(store.getState()).data;
}

export function patchConversationSummary(id: string, patch: Partial<Conversation>) {
  store.dispatch(api.util.updateQueryData('listConversations', orgCacheKey(), (draft) => {
    const item = draft.find((conversation) => conversation.id === id);
    if (item) Object.assign(item, patch);
  }));
}

export function upsertConversation(conversation: Conversation) {
  const orgId = orgCacheKey();
  const current = api.endpoints.listConversations.select(orgId)(store.getState()).data;
  if (!current) {
    store.dispatch(api.util.upsertQueryData('listConversations', orgId, [conversation]));
    return;
  }
  store.dispatch(api.util.updateQueryData('listConversations', orgId, (draft) => {
    const index = draft.findIndex((item) => item.id === conversation.id);
    if (index < 0) {
      draft.unshift(conversation);
      return;
    }
    Object.assign(draft[index], conversation);
    draft.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }));
}

export function writeConversationMessages(id: string, messages: ConversationMessage[]) {
  store.dispatch(api.util.upsertQueryData(
    'getConversationMessages',
    { orgId: orgCacheKey(), id },
    messages,
  ));
}

export function selectCachedConversations(): Conversation[] | undefined {
  return api.endpoints.listConversations.select(orgCacheKey())(store.getState()).data;
}

export function useDeleteConversationMutation() {
  const [trigger, result] = api.useDeleteConversationMutation();
  return wrapMutation(trigger, result);
}
