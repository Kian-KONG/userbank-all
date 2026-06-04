import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType } from '@/types/chat';
import type { InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';
import { CitationsList } from './CitationsList';
import { ChatMessageContent } from './ChatMessageContent';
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

/** 与常见 IM 一致：上限 640px，短内容由文字自然撑开宽度 */
const BUBBLE_CLASS =
  'box-border max-w-[640px] w-max rounded-[16px] px-5 py-3 text-[14px] leading-relaxed shadow-sm';

export function ChatMessage({ message, persona, audience, isStreaming, streamDuration }: Props) {
  const { t } = useTranslation();
  const isUser = message.role === 'user';
  const showThought = !isUser && !isStreaming && streamDuration != null && streamDuration > 0;

  return (
    <article
      className={cn(
        'flex w-full py-2',
        isUser ? 'justify-end' : 'justify-start gap-3',
      )}
    >
      {!isUser && persona && (
        <div className="shrink-0 pt-1">
          <PersonaAvatar persona={persona} size="sm" audience={audience} />
        </div>
      )}

      <div className={cn('flex flex-col', isUser ? 'items-end' : 'items-start min-w-0')}>
        {!isUser && isStreaming && (
          <p className="mb-1 px-1 text-xs text-muted-foreground">
            <ThinkingLabel />
          </p>
        )}
        {showThought && (
          <p className="mb-1 px-1 text-xs text-muted-foreground">
            {t('chat.thought')} · {streamDuration.toFixed(1)}s
          </p>
        )}

        <div
          className={cn(
            BUBBLE_CLASS,
            isUser
              ? 'bg-message-user text-on-dark [&_.markdown-link]:text-white [&_.markdown-h]:text-on-dark'
              : 'bg-message-ai text-foreground',
          )}
        >
          {message.content && <ChatMessageContent content={message.content} />}
          {isStreaming && (
            <span className="inline-block h-4 w-1.5 animate-pulse bg-current align-text-bottom opacity-70" />
          )}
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
      </div>
    </article>
  );
}
