import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType, Citation } from '@/types/chat';
import type { InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';
import { CitationsList, splitChatCitations } from './CitationsList';
import { ChatMessageContent } from './ChatMessageContent';
import { Badge } from '@/components/ui/badge';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { ThinkingLabel } from './ThinkingLabel';
import { WebSearchLabel } from './WebSearchLabel';
import { groupCitations } from './SourcePreviewPanel';
import { cn } from '@/lib/utils';

interface Props {
  message: ChatMessageType;
  persona?: Persona;
  audience?: InterviewStyle;
  isStreaming?: boolean;
  streamDuration?: number;
  showSpeakerName?: boolean;
  onOpenSources?: (citations: Citation[], citation?: Citation) => void;
}

/** 不超过聊天主区域 80%（且上限 640px）；AI 行需为头像留出空间 */
const BUBBLE_CLASS =
  'box-border w-max max-w-full rounded-[16px] px-5 py-3 text-[14px] leading-relaxed shadow-sm';

const BUBBLE_WRAPPER_USER = 'min-w-0 max-w-[min(80%,640px)]';
const BUBBLE_WRAPPER_ASSISTANT =
  'min-w-0 max-w-[min(80%,calc(100%-3.25rem),640px)]';

const STATUS_ROW_CLASS = 'mb-1 px-1 text-xs text-muted-foreground';

export function ChatMessage({
  message,
  persona,
  audience,
  isStreaming,
  streamDuration,
  showSpeakerName,
  onOpenSources,
}: Props) {
  const { t } = useTranslation();
  const isUser = message.role === 'user';
  const showThought = !isUser && !isStreaming && streamDuration != null && streamDuration > 0;
  const citations = message.citations ?? [];
  const { knowledge, web } = splitChatCitations(citations);
  const webGroups = groupCitations(web);
  const webCount = webGroups.length;
  const webTraces = (!isUser ? message.toolTraces : undefined)?.filter(
    (trace) => trace.name === 'web_search',
  ) ?? [];
  const webTrace = webTraces[webTraces.length - 1];
  const webRunning = Boolean(isStreaming && webTrace?.status === 'running');
  const showWebRow = !isUser && (webRunning || webCount > 0);
  const previewGroups = isStreaming && !webRunning ? webGroups.slice(0, 3) : [];
  const otherTraces = (!isUser && isStreaming ? message.toolTraces : undefined)?.filter(
    (trace) => trace.name !== 'web_search',
  ) ?? [];
  const hasContent = Boolean(message.content);
  const showBubble = isUser || hasContent || !isStreaming;
  const waitCentered = !isUser && Boolean(isStreaming) && !hasContent;
  const thinkingBesideAvatar = waitCentered && !showWebRow && otherTraces.length === 0;
  const showThinking = !isUser && Boolean(isStreaming);
  const showStatusRow = showThinking || showThought;
  const statusRef = useRef<HTMLDivElement>(null);
  const statusRectRef = useRef<DOMRect | null>(null);
  const wasBesideAvatarRef = useRef(thinkingBesideAvatar);
  const bubbleOpenedRef = useRef(hasContent);
  const [bubblePushing, setBubblePushing] = useState(false);
  const [statusCompressing, setStatusCompressing] = useState(false);

  useLayoutEffect(() => {
    if (!hasContent || bubbleOpenedRef.current || isUser) return;
    bubbleOpenedRef.current = true;
    setBubblePushing(true);
    setStatusCompressing(true);
    const timer = window.setTimeout(() => {
      setBubblePushing(false);
      setStatusCompressing(false);
    }, 560);
    return () => window.clearTimeout(timer);
  }, [hasContent, isUser]);

  useLayoutEffect(() => {
    const el = statusRef.current;
    if (!el || !statusCompressing) return;
    const last = el.getBoundingClientRect();
    const first = statusRectRef.current;
    statusRectRef.current = last;
    const wasBesideAvatar = wasBesideAvatarRef.current;
    wasBesideAvatarRef.current = thinkingBesideAvatar;
    if (!wasBesideAvatar || thinkingBesideAvatar || !first) return;
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)` },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [statusCompressing, thinkingBesideAvatar]);

  useLayoutEffect(() => {
    const el = statusRef.current;
    if (!el) return;
    statusRectRef.current = el.getBoundingClientRect();
    wasBesideAvatarRef.current = thinkingBesideAvatar;
  });

  return (
    <article
      className={cn(
        'flex w-full min-w-0 py-2',
        isUser ? 'justify-end' : 'justify-start gap-3',
      )}
    >
      {!isUser && persona && (
        <div className="shrink-0 self-start pt-1">
          <PersonaAvatar persona={persona} size="sm" audience={audience} />
        </div>
      )}

      <div
        className={cn(
          'flex min-w-0 flex-col',
          isUser
            ? cn('items-end', BUBBLE_WRAPPER_USER)
            : thinkingBesideAvatar
              ? 'flex-1'
              : cn('items-start', BUBBLE_WRAPPER_ASSISTANT),
        )}
      >
        {!isUser && showSpeakerName && persona && (
          <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">{persona.name}</p>
        )}

        <div className="chat-reply-stack w-full">
          {(showStatusRow || (!thinkingBesideAvatar && (showWebRow || otherTraces.length > 0))) && (
            <div className="w-full">
              {showStatusRow && (
                <div
                  ref={statusRef}
                  className={cn(
                    'thinking-status-row',
                    thinkingBesideAvatar
                      ? 'flex h-10 w-full items-center justify-start px-1'
                      : STATUS_ROW_CLASS,
                    statusCompressing && 'thinking-status-row--lift',
                  )}
                >
                  {showThought ? (
                    <span key="thought-done" className="thought-status-enter">
                      {t('chat.thought')} · {streamDuration.toFixed(1)}s
                    </span>
                  ) : (
                    <ThinkingLabel
                      variant={thinkingBesideAvatar ? 'wait' : 'active'}
                      compressing={statusCompressing}
                    />
                  )}
                </div>
              )}

              {!thinkingBesideAvatar && showWebRow && (
                <div className="mb-1 px-1">
                  {webCount > 0 ? (
                    <button
                      type="button"
                      className="max-w-full text-left hover:text-foreground"
                      onClick={() => onOpenSources?.(web)}
                    >
                      <WebSearchLabel
                        status={webRunning ? 'running' : 'done'}
                        count={webCount}
                        query={webTrace?.query}
                      />
                    </button>
                  ) : (
                    <WebSearchLabel status="running" query={webTrace?.query} />
                  )}
                  {previewGroups.length > 0 && (
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {previewGroups.map((group) => (
                        <li
                          key={group.key}
                          className="truncate text-[11px] leading-snug text-muted-foreground/80"
                        >
                          {group.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {!thinkingBesideAvatar && otherTraces.length > 0 && (
                <ul className="mb-1 flex flex-col gap-0.5 px-1">
                  {otherTraces.map((trace, index) => (
                    <li key={`${trace.name}-${index}`}>
                      <span className="text-xs text-muted-foreground">
                        {trace.status === 'running'
                          ? t('chat.tools.knowledgeSearching')
                          : (trace.summary || t('chat.tools.knowledgeDone'))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {showBubble && (
            <div
              className={cn(
                'chat-bubble-push',
                bubblePushing && 'chat-bubble-push--open',
                hasContent && !bubblePushing && 'chat-bubble-push--done',
              )}
            >
              <div className="chat-bubble-push-inner min-h-0">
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
                  {(knowledge.length > 0 || message.evidence) && (
                    <CitationsList
                      citations={citations}
                      evidence={message.evidence}
                      onOpen={(citation) => onOpenSources?.(knowledge, citation)}
                    />
                  )}
                  {message.usage && message.usage.total_tokens > 0 && (
                    <Badge variant="secondary" className="mt-2 text-xs normal-case">
                      {t('chat.tokens')}: {message.usage.total_tokens}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
