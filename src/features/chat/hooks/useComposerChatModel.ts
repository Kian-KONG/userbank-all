import { useEffect, useMemo, useState } from 'react';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import { useAvailableChatModels } from '@/features/auth/hooks/useOrgFeatures';
import {
  CHAT_MODELS,
  allowedChatModelIds,
  persistComposerChatModel,
  readComposerChatModel,
  resolveComposerChatModel,
  type ChatModelId,
} from '@/lib/chat-models';

export function useComposerChatModel() {
  const orgId = useAppSelector(selectOrganizationId);
  const availableFromApi = useAvailableChatModels();
  const models = useMemo(() => {
    const allowed = allowedChatModelIds(availableFromApi);
    return allowed.length > 0 ? allowed : [...CHAT_MODELS];
  }, [availableFromApi]);
  const [model, setModel] = useState<ChatModelId>(() => resolveComposerChatModel(orgId, models));

  useEffect(() => {
    const next = resolveComposerChatModel(orgId, models);
    setModel(next);
    if (orgId && next !== readComposerChatModel(orgId)) {
      persistComposerChatModel(orgId, next);
    }
  }, [orgId, models]);

  const selectModel = (next: ChatModelId) => {
    setModel(next);
    if (orgId) persistComposerChatModel(orgId, next);
  };

  return { models, model, selectModel };
}
