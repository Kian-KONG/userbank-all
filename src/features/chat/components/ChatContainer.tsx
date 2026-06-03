import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '@/stores/chat';
import { useConversationStore } from '@/stores/conversation';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';

export function ChatContainer() {
  const { t } = useTranslation();
  const messages = useChatStore((s) => s.messages);
  const status = useChatStore((s) => s.status);
  const error = useChatStore((s) => s.error);
  const send = useChatStore((s) => s.send);
  const selectedPersonaId = useChatStore((s) => s.selectedPersonaId);
  const loadingConversation = useConversationStore((s) => s.loadingConversation);

  const isStreaming = status === 'streaming';
  const isBusy = isStreaming || loadingConversation;

  const streamStartRef = useRef(0);
  const prevStatusRef = useRef(status);
  const [streamDuration, setStreamDuration] = useState(0);
  const [measuredMsgId, setMeasuredMsgId] = useState<string | null>(null);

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

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex-1 overflow-y-auto scrollbar-none px-4 lg:px-6 py-2">
        {loadingConversation && (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner />
          </div>
        )}

        {!loadingConversation && messages.length === 0 && status === 'idle' && (
          <p className="mt-12 text-center text-muted-foreground">
            {t('chat.interviewEmpty')}
          </p>
        )}

        {!loadingConversation && messages.map((msg) => {
          const isLastAssistant = msg.role === 'assistant' && msg === messages[messages.length - 1];
          const duration = isLastAssistant && msg.id === measuredMsgId ? streamDuration : undefined;
          return (
            <ChatMessage
              key={msg.id}
              message={msg}
              isStreaming={isStreaming && isLastAssistant}
              streamDuration={duration}
            />
          );
        })}

        {status === 'error' && error && <ErrorMessage message={error} />}
      </div>

      <ChatInput
        onSend={handleSend}
        disabled={isBusy}
      />
    </div>
  );
}
