import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType } from '@/types/chat';
import type { InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';
import { CitationsList } from './CitationsList';
import { Markdown } from '@/components/Markdown';
import { Badge } from '@/components/ui/badge';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { ThinkingLabel } from './ThinkingLabel';
import { BlockBar } from './BlockBar';
import { cn } from '@/lib/utils';

interface Props {
  message: ChatMessageType;
  persona?: Persona;
  audience?: InterviewStyle;
  isStreaming?: boolean;
  streamDuration?: number;
}

export function ChatMessage({ message, persona, audience, isStreaming, streamDuration }: Props) {
  const { t } = useTranslation();
  const isUser = message.role === 'user';
  const showThought = !isUser && !isStreaming && streamDuration != null && streamDuration > 0;

  const bubble = (
    <div
      className={cn(
        'max-w-[min(85%,640px)] rounded-[var(--radius-lg)] px-5 py-3 shadow-sm',
        isUser
          ? 'bg-message-user text-on-dark rounded-br-md [&_.markdown-link]:text-white [&_.markdown-h]:text-on-dark'
          : 'bg-message-ai text-foreground rounded-bl-md',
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
  );

  return (
    <article className={cn('flex py-2', isUser ? 'justify-end' : 'justify-start gap-3')}>
      {!isUser && persona && (
        <div className="shrink-0 pt-1">
          <PersonaAvatar persona={persona} size="sm" audience={audience} />
        </div>
      )}

      <div className={cn('flex flex-col min-w-0', isUser ? 'items-end' : 'items-start')}>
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
        {bubble}
        {!isUser && isStreaming && (
          <p className="mt-1 px-1">
            <BlockBar />
          </p>
        )}
      </div>
    </article>
  );
}
