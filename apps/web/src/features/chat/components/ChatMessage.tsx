import { memo, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChatMessage as ChatMessageType, Citation, RagEvidence } from '@/types/chat';
import type { InterviewStyle } from '@/lib/interview-style';
import type { Persona } from '@/types/persona';
import { useAppDispatch } from '@/app/hooks';
import { CitationsList } from './CitationsList';
import { ChatMessageContent } from './ChatMessageContent';
import { Badge } from '@/components/ui/badge';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { ThinkingLabel } from './ThinkingLabel';
import { WebSearchLabel } from './WebSearchLabel';
import { useMessagePresentation } from '../model/chat-selectors';
import { messagePushSettled } from '../model/chat-slice';
import { cn } from '@/lib/utils';

interface Props {
  message: ChatMessageType;
  persona?: Persona;
  audience?: InterviewStyle;
  isStreaming?: boolean;
  showSpeakerName?: boolean;
  onOpenSources?: (citations: Citation[], citation?: Citation, evidence?: RagEvidence) => void;
}

/** 不超过聊天主区域 80%（且上限 640px）；AI 行需为头像留出空间 */
const BUBBLE_CLASS =
  'box-border w-max max-w-full rounded-[16px] px-5 py-3 text-[14px] leading-relaxed shadow-sm';

const BUBBLE_WRAPPER_USER = 'min-w-0 max-w-[min(80%,640px)]';
const BUBBLE_WRAPPER_ASSISTANT =
  'min-w-0 max-w-[min(80%,calc(100%-3.25rem),640px)]';

const STATUS_ROW_CLASS = 'mb-1 px-1 text-xs text-muted-foreground';

function ChatMessageComponent({
  message,
  persona,
  audience,
  isStreaming,
  showSpeakerName,
  onOpenSources,
}: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const presentation = useMessagePresentation(message.id, Boolean(isStreaming));
  const statusRef = useRef<HTMLDivElement>(null);
  const statusRectRef = useRef<DOMRect | null>(null);

  useLayoutEffect(() => {
    if (!presentation?.thinkingBesideAvatar) return;
    const el = statusRef.current;
    if (!el) return;
    statusRectRef.current = el.getBoundingClientRect();
  }, [presentation?.thinkingBesideAvatar]);

  useLayoutEffect(() => {
    if (!presentation?.statusCompressing || !presentation.bubblePushOpen) return;

    const el = statusRef.current;
    const first = statusRectRef.current;
    if (el && first) {
      const last = el.getBoundingClientRect();
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
        el.animate(
          [
            { transform: `translate(${dx}px, ${dy}px)` },
            { transform: 'translate(0, 0)' },
          ],
          { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      }
    }

    const timer = window.setTimeout(() => {
      dispatch(messagePushSettled(message.id));
    }, 560);
    return () => window.clearTimeout(timer);
  }, [dispatch, message.id, presentation?.bubblePushOpen, presentation?.statusCompressing]);

  if (!presentation) return null;

  const bubbleClassName = cn(
    BUBBLE_CLASS,
    presentation.isUser
      ? 'bg-message-user text-on-dark [&_.markdown-link]:text-white [&_.markdown-h]:text-on-dark'
      : 'bg-message-ai text-foreground',
  );

  const bubbleBody = (
    <>
      {message.content && <ChatMessageContent content={message.content} />}
      {isStreaming && (
        <span className="inline-block h-4 w-1.5 animate-pulse bg-current align-text-bottom opacity-70" />
      )}
      {(presentation.knowledge.length > 0 || message.evidence) && (
        <CitationsList
          citations={message.citations ?? []}
          evidence={message.evidence}
          onOpen={(citation) => onOpenSources?.(presentation.knowledge, citation, message.evidence)}
        />
      )}
      {message.usage && message.usage.total_tokens > 0 && (
        <Badge variant="secondary" className="mt-2 text-xs normal-case">
          {t('chat.tokens')}: {message.usage.total_tokens}
        </Badge>
      )}
    </>
  );

  return (
    <article
      className={cn(
        'flex w-full min-w-0 py-2',
        presentation.isUser ? 'justify-end' : 'justify-start gap-3',
      )}
    >
      {!presentation.isUser && persona && (
        <div className="shrink-0 self-start pt-1">
          <PersonaAvatar persona={persona} size="sm" audience={audience} />
        </div>
      )}

      <div
        className={cn(
          'flex min-w-0 flex-col',
          presentation.isUser
            ? cn('items-end', BUBBLE_WRAPPER_USER)
            : presentation.thinkingBesideAvatar
              ? 'flex-1'
              : cn('items-start', BUBBLE_WRAPPER_ASSISTANT),
        )}
      >
        {!presentation.isUser && showSpeakerName && persona && (
          <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">{persona.name}</p>
        )}

        <div className="chat-reply-stack w-full">
          {(presentation.showStatusRow || presentation.showDetailPanel) && (
            <div className="w-full">
              {presentation.showStatusRow && (
                <div
                  ref={statusRef}
                  className={cn(
                    'thinking-status-row',
                    presentation.thinkingBesideAvatar
                      ? 'flex h-10 w-full items-center justify-start px-1'
                      : STATUS_ROW_CLASS,
                    presentation.statusCompressing && 'thinking-status-row--lift',
                  )}
                >
                  {presentation.showThought ? (
                    <span key="thought-done" className="thought-status-enter">
                      {t('chat.thought')} · {presentation.streamDuration!.toFixed(1)}s
                    </span>
                  ) : (
                    <ThinkingLabel
                      variant={presentation.thinkingVariant}
                      compressing={presentation.statusCompressing}
                    />
                  )}
                </div>
              )}

              {presentation.showDetailPanel && presentation.showWebRow && (
                <div className="mb-1 px-1">
                  {presentation.webCount > 0 ? (
                    <button
                      type="button"
                      className="max-w-full text-left hover:text-foreground"
                      onClick={() => onOpenSources?.(presentation.web)}
                    >
                      <WebSearchLabel
                        status={presentation.webRunning ? 'running' : 'done'}
                        count={presentation.webCount}
                        query={presentation.webTrace?.query}
                      />
                    </button>
                  ) : (
                    <WebSearchLabel status="running" query={presentation.webTrace?.query} />
                  )}
                  {presentation.previewTitles.length > 0 && (
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {presentation.previewTitles.map((title) => (
                        <li
                          key={title}
                          className="truncate text-[11px] leading-snug text-muted-foreground/80"
                        >
                          {title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {presentation.showDetailPanel && presentation.otherTraces.length > 0 && (
                <ul className="mb-1 flex flex-col gap-0.5 px-1">
                  {presentation.otherTraces.map((trace, index) => (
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

          {presentation.showBubble && (
            presentation.useBubblePush ? (
              <div
                className={cn(
                  'chat-bubble-push',
                  presentation.bubblePushOpen && 'chat-bubble-push--open',
                  presentation.bubblePushDone && 'chat-bubble-push--done',
                )}
              >
                <div className="chat-bubble-push-inner min-h-0">
                  <div className={bubbleClassName}>
                    {bubbleBody}
                  </div>
                </div>
              </div>
            ) : (
              <div className={bubbleClassName}>
                {bubbleBody}
              </div>
            )
          )}
        </div>
      </div>
    </article>
  );
}

export const ChatMessage = memo(ChatMessageComponent);
