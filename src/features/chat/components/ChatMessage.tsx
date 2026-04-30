import type { ChatMessage as ChatMessageType } from '../../../types/chat';
import { CitationsList } from './CitationsList';

interface Props {
  message: ChatMessageType;
}

export function ChatMessage({ message }: Props) {
  const isUser = message.role === 'user';

  return (
    <article className={`chat-message chat-message--${message.role}`}>
      <div className="chat-message__avatar">
        {isUser ? 'You' : 'AI'}
      </div>
      <div className="chat-message__body">
        <p className="chat-message__content">{message.content}</p>
        {message.citations && <CitationsList citations={message.citations} />}
        {message.usage && (
          <small className="chat-message__usage">
            Tokens: {message.usage.total_tokens}
          </small>
        )}
      </div>
    </article>
  );
}
