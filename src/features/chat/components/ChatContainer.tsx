import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Copy, Link, Sparkles } from 'lucide-react';
import { useChatStore } from '@/stores/chat';
import { apiClient } from '@/services/api-client';
import { personaClient } from '@/services/persona-client';
import { copyToClipboard } from '@/lib/copy';
import { getErrorMessage } from '@/lib/errors';
import { queryClient } from '@/lib/query-client';
import { getOrgQueryKeys } from '@/hooks/useOrgQueryKeys';
import { ChatMessage } from './ChatMessage';
import { AssistPromptMenu } from './AssistPromptMenu';
import { ChatInput } from './ChatInput';
import { ChatModelSelector } from './ChatModelSelector';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import { useCanSwitchChatModel, useAvailableChatModels } from '@/features/auth/hooks/useOrgFeatures';
import { useAuthStore } from '@/stores/auth';
import { type ChatModelId } from '@/lib/chat-models';
import type { Conversation } from '@/types/chat';
import type { Persona } from '@/types/persona';

interface Props {
  personas: Persona[];
  conversations: Conversation[];
  activeConversationId: string | null;
  loadingConversation: boolean;
}

function formatSessionLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}-${day} Session 1`;
}

export function ChatContainer({
  personas,
  conversations,
  activeConversationId,
  loadingConversation,
}: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const messages = useChatStore((s) => s.messages);
  const status = useChatStore((s) => s.status);
  const error = useChatStore((s) => s.error);
  const send = useChatStore((s) => s.send);
  const selectedPersonaIds = useChatStore((s) => s.selectedPersonaIds);
  const streamingMessageIds = useChatStore((s) => s.streamingMessageIds);
  const conversationId = useChatStore((s) => s.conversationId);
  const conversationTitle = useChatStore((s) => s.conversationTitle);
  const draftConversation = useChatStore((s) => s.draftConversation);
  const interviewStyle = useChatStore((s) => s.interviewStyle);
  const chatModel = useChatStore((s) => s.chatModel);
  const setChatModel = useChatStore((s) => s.setChatModel);
  const initChatModelForOrg = useChatStore((s) => s.initChatModelForOrg);
  const organizationId = useAuthStore((s) => s.organizationId);
  const canSwitchChatModel = useCanSwitchChatModel();
  const availableChatModels = useAvailableChatModels();

  const isStreaming = status === 'streaming';
  const isBusy = isStreaming || loadingConversation;

  const streamStartRef = useRef(0);
  const prevStatusRef = useRef(status);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [streamDuration, setStreamDuration] = useState(0);
  const [measuredMsgId, setMeasuredMsgId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [distilling, setDistilling] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null);

  const personaMap = useMemo(() => {
    const map = new Map<string, Persona>();
    for (const p of personas) map.set(p.id, p);
    return map;
  }, [personas]);

  const activeConversation = conversations.find((c) => c.id === (activeConversationId ?? conversationId));

  const chatTitle =
    conversationTitle?.trim()
    || activeConversation?.title?.trim()
    || (!conversationId && selectedPersonaIds.length > 0 && (draftConversation || messages.length > 0)
      ? t('chat.newConversation')
      : '');

  const sessionLabel = useMemo(() => {
    const ts = messages[0]?.timestamp ?? Date.now();
    return formatSessionLabel(ts);
  }, [messages]);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;

    if (status === 'streaming' && prev !== 'streaming') {
      streamStartRef.current = Date.now();
      setStreamDuration(0);
    }

    if (status !== 'streaming' && prev === 'streaming') {
      const elapsed = (Date.now() - streamStartRef.current) / 1000;
      const lastMsg = messages[messages.length - 1];
      if (lastMsg?.role === 'assistant') {
        setStreamDuration(elapsed);
        setMeasuredMsgId(lastMsg.id);
      }
    }

    if (status === 'error') {
      streamStartRef.current = 0;
      setStreamDuration(0);
      setMeasuredMsgId(null);
    }
  }, [status, messages]);

  const prevMessagesLenRef = useRef(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const prevLen = prevMessagesLenRef.current;
    prevMessagesLenRef.current = messages.length;

    if (messages.length === 0) return;

    const scrollToBottom = () => {
      el.scrollTop = el.scrollHeight;
    };

    if (messages.length > prevLen) {
      scrollToBottom();
      return;
    }

    if (isStreaming) {
      const lastEl = el.lastElementChild;
      if (!lastEl) return;
      const bottom = lastEl.getBoundingClientRect().bottom;
      const container = el.getBoundingClientRect().bottom;
      if (container - bottom <= 100) {
        scrollToBottom();
      }
    }
  }, [messages, isStreaming]);

  useEffect(() => {
    if (!loadingConversation && messages.length > 0) {
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
        prevMessagesLenRef.current = messages.length;
      }
    }
  }, [loadingConversation, messages.length]);

  const handleSend = (content: string) => {
    setStreamDuration(0);
    setMeasuredMsgId(null);
    setUiError(null);
    if (!canChat) return;
    send(content, activeSelectedPersonaIds);
  };

  const handleCopy = async () => {
    const markdown = messages
      .map((m) => {
        if (m.role === 'user') {
          return `**${t('chat.you')}:** ${m.content}`;
        }
        const name = m.personaId
          ? personaMap.get(m.personaId)?.name ?? t('chat.ai')
          : personaMap.get(selectedPersonaIds[0])?.name ?? t('chat.ai');
        return `**${name}:** ${m.content}`;
      })
      .join('\n\n');
    const didCopy = await copyToClipboard(markdown);
    if (!didCopy) {
      setUiError('Unable to copy the conversation right now.');
      return;
    }

    setUiError(null);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (!conversationId) return;
    try {
      const share = await apiClient.shareConversation(conversationId);
      const didCopy = await copyToClipboard(`${window.location.origin}${share.url}`);
      if (!didCopy) {
        setUiError('The share link was created, but copying it failed.');
        return;
      }

      setUiError(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      setUiError(getErrorMessage(e, 'Unable to share this conversation right now.'));
    }
  };

  const handleDistill = async () => {
    if (!conversationId || messages.length === 0 || distilling) return;

    setDistilling(true);
    setUiError(null);
    try {
      const result = await personaClient.distillFromConversation({ conversationId });
      await queryClient.invalidateQueries({ queryKey: getOrgQueryKeys().personas });
      navigate(`/persona/management/${result.personaId}`);
    } catch (e) {
      setUiError(getErrorMessage(e, t('chat.distill.error')));
    } finally {
      setDistilling(false);
    }
  };

  const activeSelectedPersonaIds = useMemo(
    () => selectedPersonaIds.filter((id) => personaMap.has(id)),
    [selectedPersonaIds, personaMap],
  );

  const canChat = activeSelectedPersonaIds.length > 0;
  const isGroupMode = activeSelectedPersonaIds.length > 1;

  useEffect(() => {
    if (organizationId) {
      initChatModelForOrg(organizationId);
    }
  }, [organizationId, initChatModelForOrg]);

  useEffect(() => {
    if (!canSwitchChatModel || availableChatModels.length === 0) return;
    if (!availableChatModels.includes(chatModel)) {
      setChatModel(availableChatModels[0] as ChatModelId);
    }
  }, [canSwitchChatModel, availableChatModels, chatModel, setChatModel]);

  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-background"
      data-interview-style={interviewStyle}
    >
      <header className="shrink-0 px-4 lg:px-8 pt-5 pb-3 relative">
        <div className="flex items-start justify-between gap-4">
          {chatTitle ? (
            <h1
              className="flex-1 min-w-0 truncate text-left text-base lg:text-lg font-bold pl-0 pr-2 lg:pr-16"
              title={chatTitle}
            >
              {chatTitle}
            </h1>
          ) : (
            <div className="flex-1 min-h-[1.75rem]" />
          )}
          <div className="hidden lg:flex items-center gap-1 shrink-0 -mt-1 absolute right-4 lg:right-8 top-5">
            <button
              type="button"
              onClick={handleDistill}
              disabled={!conversationId || messages.length === 0 || distilling || isBusy}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover transition-colors disabled:opacity-30"
              aria-label={t('chat.distill.action')}
              title={t('chat.distill.action')}
            >
              <Sparkles className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleCopy}
              disabled={messages.length === 0}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover transition-colors disabled:opacity-30"
              aria-label={t('chat.copy')}
            >
              <Copy className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleShare}
              disabled={!conversationId}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover transition-colors disabled:opacity-30"
              aria-label={t('chat.share')}
            >
              <Link className="h-4 w-4" />
            </button>
            {copied && (
              <span className="text-xs text-primary font-medium">{t('chat.copied')}</span>
            )}
          </div>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 min-w-0 overflow-x-hidden overflow-y-auto scrollbar-none px-4 lg:px-8 py-4">
        {loadingConversation && (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner />
          </div>
        )}

        {!loadingConversation && messages.length === 0 && status === 'idle' && (
          <p className="mt-12 text-center text-muted-foreground">{t('chat.interviewEmpty')}</p>
        )}

        {!loadingConversation && messages.length > 0 && (
          <div className="flex justify-center mb-6">
            <span className="text-xs text-muted-foreground px-3 py-1 rounded-full bg-sidebar">
              {sessionLabel}
            </span>
          </div>
        )}

        {!loadingConversation &&
          messages.map((msg) => {
            const msgPersona = msg.personaId ? personaMap.get(msg.personaId) : personaMap.get(selectedPersonaIds[0]);
            const isStreamingMsg = isStreaming
              && msg.role === 'assistant'
              && streamingMessageIds.includes(msg.id);
            const duration =
              !isStreaming && msg.id === measuredMsgId ? streamDuration : undefined;
            return (
              <ChatMessage
                key={msg.id}
                message={msg}
                persona={msgPersona}
                audience={interviewStyle}
                isStreaming={isStreamingMsg}
                streamDuration={duration}
                showSpeakerName={isGroupMode && msg.role === 'assistant'}
              />
            );
          })}

        {status === 'error' && error && <ErrorMessage message={error} />}
        {status !== 'error' && uiError && <ErrorMessage message={uiError} />}
      </div>

      {!canChat && (
        <p className="px-4 lg:px-8 pb-2 text-center text-sm text-muted-foreground">
          {t('chat.selectPersonaToChat')}
        </p>
      )}
      {messages.length > 0 && (
        <AssistPromptMenu
          disabled={isBusy || !canChat}
          messageCount={messages.length}
          conversationId={conversationId}
          interviewStyle={interviewStyle}
        />
      )}
      {canSwitchChatModel && canChat && (
        <div className="px-4 lg:px-8 pb-2 flex justify-end">
          <ChatModelSelector
            models={availableChatModels}
            value={chatModel}
            onChange={setChatModel}
            disabled={isBusy}
          />
        </div>
      )}
      <ChatInput
        onSend={handleSend}
        disabled={isBusy || !canChat}
        placeholder={canChat ? undefined : t('chat.selectPersonaToChat')}
      />
    </div>
  );
}
