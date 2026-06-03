import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Link } from 'lucide-react';
import { useChatStore } from '@/stores/chat';
import { useConversationStore } from '@/stores/conversation';
import { apiClient } from '@/services/api-client';
import { copyToClipboard } from '@/lib/copy';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { PersonaSelector } from './PersonaSelector';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import type { Persona } from '@/types/persona';

interface Props {
  personas: Persona[];
  onPersonaChange: (id: string) => void;
}

function formatSessionLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${month}-${day} Session 1`;
}

export function ChatContainer({ personas, onPersonaChange }: Props) {
  const { t } = useTranslation();
  const messages = useChatStore((s) => s.messages);
  const status = useChatStore((s) => s.status);
  const error = useChatStore((s) => s.error);
  const send = useChatStore((s) => s.send);
  const selectedPersonaId = useChatStore((s) => s.selectedPersonaId);
  const conversationId = useChatStore((s) => s.conversationId);
  const interviewStyle = useChatStore((s) => s.interviewStyle);
  const loadingConversation = useConversationStore((s) => s.loadingConversation);
  const conversations = useConversationStore((s) => s.conversations);
  const activeId = useConversationStore((s) => s.activeId);

  const isStreaming = status === 'streaming';
  const isBusy = isStreaming || loadingConversation;

  const streamStartRef = useRef(0);
  const prevStatusRef = useRef(status);
  const [streamDuration, setStreamDuration] = useState(0);
  const [measuredMsgId, setMeasuredMsgId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activePersona = personas.find((p) => p.id === selectedPersonaId);
  const activeConversation = conversations.find((c) => c.id === (activeId ?? conversationId));

  const chatTitle = useMemo(() => {
    if (activeConversation?.title?.trim()) return activeConversation.title.trim();
    if (messages.length > 0) {
      const firstUser = messages.find((m) => m.role === 'user');
      if (firstUser?.content) {
        const trimmed = firstUser.content.trim();
        return trimmed.length > 60 ? `${trimmed.slice(0, 60)}...` : trimmed;
      }
    }
    return t('chat.generatedTitle');
  }, [activeConversation, messages, t]);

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

  const handleSend = (content: string) => {
    setStreamDuration(0);
    setMeasuredMsgId(null);
    send(content, undefined, selectedPersonaId || undefined);
  };

  const handleCopy = async () => {
    const markdown = messages
      .map((m) => `**${m.role === 'user' ? t('chat.you') : activePersona?.name ?? t('chat.ai')}:** ${m.content}`)
      .join('\n\n');
    await copyToClipboard(markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (!conversationId) return;
    try {
      const share = await apiClient.shareConversation(conversationId);
      await copyToClipboard(`${window.location.origin}${share.url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <div
      className="flex-1 flex flex-col min-h-0 bg-background"
      data-interview-style={interviewStyle}
    >
      <header className="shrink-0 px-4 lg:px-8 pt-5 pb-3 border-b border-border/60">
        <div className="flex items-start justify-between gap-4">
          <div className="shrink-0 w-[180px] hidden sm:block">
            {activePersona && (
              <PersonaSelector
                personas={personas}
                selectedId={selectedPersonaId}
                onChange={onPersonaChange}
                disabled={isBusy}
              />
            )}
          </div>
          <h1 className="flex-1 text-center text-base lg:text-lg font-bold leading-snug px-2">
            {chatTitle}
          </h1>
          <div className="hidden lg:flex items-center gap-1 shrink-0 -mt-1">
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

      <div className="flex-1 overflow-y-auto scrollbar-none px-4 lg:px-8 py-4">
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
            const isLastAssistant = msg.role === 'assistant' && msg === messages[messages.length - 1];
            const duration =
              isLastAssistant && msg.id === measuredMsgId ? streamDuration : undefined;
            return (
              <ChatMessage
                key={msg.id}
                message={msg}
                persona={activePersona}
                audience={interviewStyle}
                isStreaming={isStreaming && isLastAssistant}
                streamDuration={duration}
              />
            );
          })}

        {status === 'error' && error && <ErrorMessage message={error} />}
      </div>

      <ChatInput onSend={handleSend} disabled={isBusy} />
    </div>
  );
}
