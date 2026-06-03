import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType } from '@/types/chat';
import { CitationsList } from './CitationsList';
import { Markdown } from '@/components/Markdown';
import { Badge } from '@/components/ui/badge';
import { ThinkingLabel } from './ThinkingLabel';
import { BlockBar } from './BlockBar';
import { cn } from '@/lib/utils';

interface Props {
  message: ChatMessageType;
  isStreaming?: boolean;
  streamDuration?: number;
}

export function ChatMessage({ message, isStreaming, streamDuration }: Props) {
  const { t } = useTranslation();
  const isUser = message.role === 'user';
  const showThought = !isUser && !isStreaming && streamDuration != null && streamDuration > 0;

  return (
    <article className={cn('flex flex-col py-2', isUser ? 'items-end' : 'items-start')}>
      {!isUser && isStreaming && (
        <p className="text-xs text-muted-foreground mb-1 px-1">
          <ThinkingLabel />
        </p>
      )}
      {showThought && (
        <p className="text-xs text-muted-foreground mb-1 px-1">
          {t('chat.thought')} · {streamDuration.toFixed(1)}s
        </p>
      )}
      <div
        className={cn(
          'max-w-[85%] rounded-md px-4 py-2.5',
          isUser
            ? 'bg-message-user text-on-dark'
            : 'bg-message-ai text-foreground',
        )}
      >
        <div className="min-w-0 break-words text-sm leading-relaxed">
          {message.content && <Markdown content={message.content} />}
          {isStreaming && (
            <span className="inline-block w-1.5 h-4 ml-0.5 bg-current opacity-70 animate-pulse align-text-bottom" />
          )}
        </div>
        {message.citations && message.citations.length > 0 && (
          <CitationsList citations={message.citations} />
        )}
        {message.usage && message.usage.total_tokens > 0 && (
          <Badge variant="secondary" className="mt-2 text-xs normal-case">
            {t('chat.tokens')}: {message.usage.total_tokens}
          </Badge>
        )}
      </div>
      {!isUser && isStreaming && (
        <p className="mt-1 px-1">
          <BlockBar />
        </p>
      )}
    </article>
  );
}
