import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType } from '@/types/chat';
import type { InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';
import { CitationsList } from './CitationsList';
import { ChatMessageContent } from './ChatMessageContent';
import { Badge } from '@/components/ui/badge';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { ThinkingLabel } from './ThinkingLabel';
import { cn } from '@/lib/utils';

interface Props {
  message: ChatMessageType;
  persona?: Persona;
  audience?: InterviewStyle;
  isStreaming?: boolean;
  streamDuration?: number;
  showSpeakerName?: boolean;
}

/** 不超过聊天主区域 80%（且上限 640px）；AI 行需为头像留出空间 */
const BUBBLE_CLASS =
  'box-border w-max max-w-full rounded-[16px] px-5 py-3 text-[14px] leading-relaxed shadow-sm';

const BUBBLE_WRAPPER_USER = 'min-w-0 max-w-[min(80%,640px)]';
const BUBBLE_WRAPPER_ASSISTANT =
  'min-w-0 max-w-[min(80%,calc(100%-3.25rem),640px)]';

export function ChatMessage({ message, persona, audience, isStreaming, streamDuration, showSpeakerName }: Props) {
  const { t } = useTranslation();
  const isUser = message.role === 'user';
  const showThought = !isUser && !isStreaming && streamDuration != null && streamDuration > 0;
  const citations = message.citations ?? [];
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [activeCite, setActiveCite] = useState<number | null>(null);

  const selectCite = useCallback((index: number) => {
    setSourcesOpen(true);
    setActiveCite(index);
  }, []);

  return (
    <article
      className={cn(
        'flex w-full min-w-0 py-2',
        isUser ? 'justify-end' : 'justify-start gap-3',
      )}
    >
      {!isUser && persona && (
        <div className="shrink-0 pt-1">
          <PersonaAvatar persona={persona} size="sm" audience={audience} />
        </div>
      )}

      <div
        className={cn(
          'flex flex-col',
          isUser ? cn('items-end', BUBBLE_WRAPPER_USER) : cn('items-start', BUBBLE_WRAPPER_ASSISTANT),
        )}
      >
        {!isUser && showSpeakerName && persona && (
          <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">{persona.name}</p>
        )}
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
          {message.content && (
            <ChatMessageContent
              content={message.content}
              citationCount={citations.length}
              activeCiteIndex={activeCite}
              onCiteClick={selectCite}
            />
          )}
          {isStreaming && (
            <span className="inline-block h-4 w-1.5 animate-pulse bg-current align-text-bottom opacity-70" />
          )}
          {citations.length > 0 && (
            <CitationsList
              citations={citations}
              open={sourcesOpen}
              activeIndex={activeCite}
              onOpenChange={setSourcesOpen}
              onSelect={selectCite}
            />
          )}
          {message.usage && message.usage.total_tokens > 0 && (
            <Badge variant="secondary" className="mt-2 text-xs normal-case">
              {t('chat.tokens')}: {message.usage.total_tokens}
            </Badge>
          )}
        </div>
      </div>
    </article>
  );
}
