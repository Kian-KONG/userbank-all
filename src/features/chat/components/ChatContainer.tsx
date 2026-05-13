import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { useChatStore } from '@/stores/chat';
import { useConversationStore } from '@/stores/conversation';
import { usePersonaStore } from '@/stores/persona';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';

export function ChatContainer() {
  const { t } = useTranslation();
  const { messages, status, error, send } = useChatStore();
  const loadingConversation = useConversationStore((s) => s.loadingConversation);
  const { personas, fetchPersonas } = usePersonaStore();
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>('');

  const isSending = status === 'sending';
  const isStreaming = status === 'streaming';
  const isBusy = isSending || isStreaming || loadingConversation;

  useEffect(() => {
    fetchPersonas();
  }, [fetchPersonas]);

  const handleSend = (content: string) => {
    send(content, undefined, selectedPersonaId || undefined);
  };

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 overflow-y-auto pb-4">
        {loadingConversation && (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner />
          </div>
        )}

        {!loadingConversation && messages.length === 0 && status === 'idle' && (
          <p className="mt-12 text-center text-muted-foreground">
            {t('chat.empty')}
          </p>
        )}

        {!loadingConversation && messages.map((msg) => (
          <ChatMessage key={msg.id} message={msg} isStreaming={isStreaming && msg.role === 'assistant' && msg === messages[messages.length - 1]} />
        ))}

        {isSending && (
          <div className="py-4 text-center">
            <LoadingSpinner />
          </div>
        )}

        {status === 'error' && error && <ErrorMessage message={error} />}
      </div>

      {personas.length > 0 && (
        <div className="px-3 pb-1">
          <select
            value={selectedPersonaId}
            onChange={(e) => setSelectedPersonaId(e.target.value)}
            disabled={isBusy}
            className="w-full rounded-md border border-border bg-card px-3 py-1.5 text-sm text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
          >
            <option value="">{t('chat.defaultPersona')}</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
      )}

      <ChatInput onSend={handleSend} disabled={isBusy} />
    </div>
  );
}
