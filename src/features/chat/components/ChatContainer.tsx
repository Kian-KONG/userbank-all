import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Link } from 'lucide-react';
import { useChatStore } from '@/stores/chat';
import { APP_ASSIST_SRC } from '@/constants';
import { apiClient } from '@/services/api-client';
import { copyToClipboard } from '@/lib/copy';
import { getErrorMessage } from '@/lib/errors';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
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

const ASSIST_PROMPTS = [
  'Ask user about real experience',
  'Try to prompt with more context',
  'Contact BMC/UX for real user testing',
];

export function ChatContainer({
  personas,
  conversations,
  activeConversationId,
  loadingConversation,
}: Props) {
  const { t } = useTranslation();
  const messages = useChatStore((s) => s.messages);
  const status = useChatStore((s) => s.status);
  const error = useChatStore((s) => s.error);
  const send = useChatStore((s) => s.send);
  const selectedPersonaIds = useChatStore((s) => s.selectedPersonaIds);
  const streamingPersonaId = useChatStore((s) => s.streamingPersonaId);
  const conversationId = useChatStore((s) => s.conversationId);
  const conversationTitle = useChatStore((s) => s.conversationTitle);
  const draftConversation = useChatStore((s) => s.draftConversation);
  const interviewStyle = useChatStore((s) => s.interviewStyle);

  const isStreaming = status === 'streaming';
  const isBusy = isStreaming || loadingConversation;

  const streamStartRef = useRef(0);
  const prevStatusRef = useRef(status);
  const [streamDuration, setStreamDuration] = useState(0);
  const [measuredMsgId, setMeasuredMsgId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null);
  const [assistOpen, setAssistOpen] = useState(false);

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

  useEffect(() => {
    if (messages.length === 0) setAssistOpen(false);
  }, [messages.length]);

  const handleSend = (content: string) => {
    setStreamDuration(0);
    setMeasuredMsgId(null);
    setUiError(null);
    setAssistOpen(false);
    if (!canChat) return;
    send(content, undefined, activeSelectedPersonaIds);
  };

  const handleAssistSend = (content: string) => {
    if (isBusy || !canChat) return;
    handleSend(content);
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

  const activeSelectedPersonaIds = useMemo(
    () => selectedPersonaIds.filter((id) => personaMap.has(id)),
    [selectedPersonaIds, personaMap],
  );

  const canChat = activeSelectedPersonaIds.length > 0;
  const isGroupMode = activeSelectedPersonaIds.length > 1;

  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-background"
      data-interview-style={interviewStyle}
    >
      <header className="shrink-0 px-4 lg:px-8 pt-5 pb-3 relative">
        <div className="flex items-start justify-between gap-4">
          {chatTitle ? (
            <h1 className="flex-1 text-center text-base lg:text-lg font-bold leading-snug px-2 lg:px-16">
              {chatTitle}
            </h1>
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

      <div className="flex-1 min-w-0 overflow-x-hidden overflow-y-auto scrollbar-none px-4 lg:px-8 py-4">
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
              && (streamingPersonaId
                ? msg.personaId === streamingPersonaId
                : msg === messages[messages.length - 1]);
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
        <div className="relative z-50 shrink-0 bg-background px-4 lg:px-8 pt-2">
          <div className="relative flex justify-end">
            {assistOpen && (
              <div className="absolute bottom-full right-0 z-50 mb-2 w-[280px] overflow-hidden rounded-md border border-border bg-background shadow-lg">
                {ASSIST_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleAssistSend(prompt)}
                    disabled={isBusy || !canChat}
                    className="block w-full px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-sidebar-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setAssistOpen((open) => !open)}
              disabled={isBusy || !canChat}
              className="h-8 w-[116px] shrink-0 overflow-hidden rounded-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              aria-haspopup="menu"
              aria-expanded={assistOpen}
              aria-label="Open assist prompts"
            >
              <img
                src={APP_ASSIST_SRC}
                alt=""
                aria-hidden="true"
                className="h-8 w-[116px] object-contain"
              />
            </button>
          </div>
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
