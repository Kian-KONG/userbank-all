import { useTranslation } from 'react-i18next';
import { useChatStore } from '@/stores/chat';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';

export function ChatContainer() {
  const { t } = useTranslation();
  const { messages, status, error, send } = useChatStore();
  const isSending = status === 'sending';
  const isStreaming = status === 'streaming';
  const isBusy = isSending || isStreaming;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 overflow-y-auto pb-4">
        {messages.length === 0 && status === 'idle' && (
          <p className="mt-12 text-center text-muted-foreground">
            {t('chat.empty')}
          </p>
        )}

        {messages.map((msg) => (
          <ChatMessage key={msg.id} message={msg} isStreaming={isStreaming && msg.role === 'assistant' && msg === messages[messages.length - 1]} />
        ))}

        {isSending && (
          <div className="py-4 text-center">
            <LoadingSpinner />
          </div>
        )}

        {status === 'error' && error && <ErrorMessage message={error} />}
      </div>

      <ChatInput onSend={send} disabled={isBusy} />
    </div>
  );
}
