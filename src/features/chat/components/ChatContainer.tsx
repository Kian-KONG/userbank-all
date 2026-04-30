import { useChat } from '../../../hooks/useChat';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { LoadingSpinner } from '../../../components/LoadingSpinner';
import { ErrorMessage } from '../../../components/ErrorMessage';

export function ChatContainer() {
  const { messages, status, error, send } = useChat();
  const isSending = status === 'sending';

  return (
    <div className="chat-container">
      <div className="chat-container__messages">
        {messages.length === 0 && status === 'idle' && (
          <p className="chat-container__empty">Start a conversation.</p>
        )}

        {messages.map((msg) => (
          <ChatMessage key={msg.id} message={msg} />
        ))}

        {isSending && (
          <div className="chat-container__loading">
            <LoadingSpinner />
          </div>
        )}

        {status === 'error' && error && <ErrorMessage message={error} />}
      </div>

      <ChatInput onSend={send} disabled={isSending} />
    </div>
  );
}
