import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import {
  selectChatError,
  selectChatMessages,
  selectChatStatus,
  selectConversationId,
  selectConversationTitle,
  selectDraftConversation,
  selectInterviewStyle,
  selectSelectedPersonaIds,
  selectStreamingMessageIds,
} from '@/features/chat/model/chat-selectors';
import { sendMessage } from '@/features/chat/model/chat-thunks';
import { copyToClipboard } from '@/lib/copy';
import { ChatMessage } from './ChatMessage';
import { AssistPromptMenu } from './AssistPromptMenu';
import { ChatInput } from './ChatInput';
import { SourcePreviewPanel, sourceGroupKey } from './SourcePreviewPanel';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import { CHAT_INSET_CLASS, PageTitle } from '@/components/PageChrome';
import { cn } from '@/lib/utils';
import type { Citation, Conversation } from '@/types/chat';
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
  const dispatch = useAppDispatch();
  const messages = useAppSelector(selectChatMessages);
  const status = useAppSelector(selectChatStatus);
  const error = useAppSelector(selectChatError);
  const selectedPersonaIds = useAppSelector(selectSelectedPersonaIds);
  const streamingMessageIds = useAppSelector(selectStreamingMessageIds);
  const conversationId = useAppSelector(selectConversationId);
  const conversationTitle = useAppSelector(selectConversationTitle);
  const draftConversation = useAppSelector(selectDraftConversation);
  const interviewStyle = useAppSelector(selectInterviewStyle);

  const isStreaming = status === 'streaming';
  const isBusy = isStreaming || loadingConversation;

  const streamStartRef = useRef(0);
  const prevStatusRef = useRef(status);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [streamDuration, setStreamDuration] = useState(0);
  const [measuredMsgId, setMeasuredMsgId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null);
  const [sourcePreview, setSourcePreview] = useState<{
    citations: Citation[];
    activeKey: string;
  } | null>(null);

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

  useEffect(() => {
    setSourcePreview(null);
  }, [activeConversationId, conversationId]);

  const openSources = (citations: Citation[], citation?: Citation) => {
    if (citations.length === 0) return;
    const activeKey = sourceGroupKey(citation ?? citations[0]);
    setSourcePreview((prev) => {
      if (prev && prev.citations === citations && prev.activeKey === activeKey) {
        return null;
      }
      return { citations, activeKey };
    });
  };

  const handleSend = (content: string) => {
    setStreamDuration(0);
    setMeasuredMsgId(null);
    setUiError(null);
    if (!canChat) return;
    void dispatch(sendMessage({ content, personaIds: activeSelectedPersonaIds }));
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

  const activeSelectedPersonaIds = useMemo(
    () => selectedPersonaIds.filter((id) => personaMap.has(id)),
    [selectedPersonaIds, personaMap],
  );

  const canChat = activeSelectedPersonaIds.length > 0;
  const isGroupMode = activeSelectedPersonaIds.length > 1;

  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1 bg-background"
      data-interview-style={interviewStyle}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className={cn('relative shrink-0 pt-5 pb-3', CHAT_INSET_CLASS)}>
        <div className="flex items-start justify-between gap-4">
          {chatTitle ? (
            <PageTitle
              variant="chat"
              className="min-w-0 flex-1 truncate text-left pl-0 pr-2 lg:pr-16"
              title={chatTitle}
            >
              {chatTitle}
            </PageTitle>
          ) : (
            <div className="flex-1 min-h-[1.75rem]" />
          )}
          <div className="hidden lg:flex items-center gap-1 shrink-0 -mt-1 absolute right-4 lg:right-8 top-5">
            <button
              type="button"
              onClick={handleCopy}
              disabled={messages.length === 0}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover transition-colors disabled:opacity-30"
              aria-label={t('chat.copy')}
            >
              <Copy className="h-4 w-4" />
            </button>
            {copied && (
              <span className="text-xs text-primary font-medium">{t('chat.copied')}</span>
            )}
          </div>
        </div>
      </header>

      <div ref={scrollRef} className={cn('relative flex-1 min-w-0 overflow-x-hidden overflow-y-auto scrollbar-none py-4', CHAT_INSET_CLASS)}>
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
                onOpenSources={openSources}
              />
            );
          })}

        {status === 'error' && error && <ErrorMessage message={error} />}
        {status !== 'error' && uiError && <ErrorMessage message={uiError} />}
      </div>

      {!canChat && (
        <p className={cn('pb-2 text-center text-sm text-muted-foreground', CHAT_INSET_CLASS)}>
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
      <ChatInput
        onSend={handleSend}
        disabled={isBusy || !canChat}
        placeholder={canChat ? undefined : t('chat.selectPersonaToChat')}
      />
      </div>
      {sourcePreview && (
        <SourcePreviewPanel
          citations={sourcePreview.citations}
          activeKey={sourcePreview.activeKey}
          onSelect={(key) =>
            setSourcePreview((prev) => (prev ? { ...prev, activeKey: key } : prev))
          }
          onClose={() => setSourcePreview(null)}
        />
      )}
    </div>
  );
}
