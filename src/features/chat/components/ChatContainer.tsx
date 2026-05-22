import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useChatStore } from '@/stores/chat';
import { useConversationStore } from '@/stores/conversation';
import { usePersonaStore } from '@/stores/persona';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';

export function ChatContainer() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const messages = useChatStore((s) => s.messages);
  const status = useChatStore((s) => s.status);
  const error = useChatStore((s) => s.error);
  const send = useChatStore((s) => s.send);
  const loadingConversation = useConversationStore((s) => s.loadingConversation);
  const { personas, fetchPersonas } = usePersonaStore();
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>('');

  const isSending = status === 'sending';
  const isStreaming = status === 'streaming';
  const isBusy = isSending || isStreaming || loadingConversation;

  useEffect(() => {
    fetchPersonas();
  }, [fetchPersonas]);

  useEffect(() => {
    const personaParam = searchParams.get('persona');
    if (personaParam) {
      setSelectedPersonaId(personaParam);
    }
  }, [searchParams]);

  const handleSend = (content: string) => {
    send(content, undefined, selectedPersonaId || undefined);
  };

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <div className="flex-1 overflow-y-auto pb-4 scrollbar-none">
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

      <ChatInput
        onSend={handleSend}
        disabled={isBusy}
        personas={personas}
        selectedPersonaId={selectedPersonaId}
        onPersonaChange={setSelectedPersonaId}
      />
    </div>
  );
}
