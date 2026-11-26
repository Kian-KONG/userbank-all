import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import { useAvailableChatModels, useChatModelsReady } from '@/features/auth/hooks/useOrgFeatures';
import {
  CHAT_MODELS,
  allowedChatModelIds,
  chatModelLabel,
  persistComposerChatModel,
  readComposerChatModel,
  resolveComposerChatModel,
  type ChatModelId,
} from '@/lib/chat-models';

export function useComposerChatModel() {
  const { t } = useTranslation();
  const orgId = useAppSelector(selectOrganizationId);
  const availableFromApi = useAvailableChatModels();
  const ready = useChatModelsReady();

  // While the allowlist is unknown, show no models instead of the full
  // catalogue so the picker renders a loading/disabled state.
  const models = useMemo(() => {
    if (!ready) return [] as ChatModelId[];
    const allowed = allowedChatModelIds(availableFromApi);
    return allowed.length > 0 ? allowed : [...CHAT_MODELS];
  }, [ready, availableFromApi]);

  const [model, setModel] = useState<ChatModelId>(() => readComposerChatModel(orgId));
  const [notice, setNotice] = useState<string | null>(null);
  const prevModelRef = useRef(model);

  useEffect(() => {
    if (!ready) return;
    const stored = readComposerChatModel(orgId);
    const next = resolveComposerChatModel(orgId, models);
    setModel(next);
    if (orgId && next !== stored) {
      persistComposerChatModel(orgId, next);
    }
    // Tell the user when their remembered choice was rewritten because the
    // org no longer allows it (skip the very first resolution).
    if (next !== prevModelRef.current && next !== stored) {
      setNotice(t('settings.chatModel.autoSwitched', { model: chatModelLabel(next) }));
    }
    prevModelRef.current = next;
  }, [orgId, models, ready, t]);

  const selectModel = (next: ChatModelId) => {
    setModel(next);
    setNotice(null);
    prevModelRef.current = next;
    if (orgId) persistComposerChatModel(orgId, next);
  };

  return { models, model, selectModel, loading: !ready, notice };
}