import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Briefcase, ChevronDown, ChevronRight, ShoppingBag, Trash2, Loader2 } from 'lucide-react';
import { useAppSelector } from '@/app/hooks';
import {
  selectConversationId,
  selectDraftConversation,
  selectHasChatMessages,
  selectSettledAssistantPreview,
  selectSettledDraftPreview,
} from '@/features/chat/model/chat-selectors';
import { useConversationPreviewPrefetch } from '@/features/chat/hooks/useConversationPreviewPrefetch';
import { NewChatPersonaModal } from '@/features/chat/components/NewChatPersonaModal';
import { ErrorMessage } from '@/components/ErrorMessage';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { personaDisplayDescription } from '@/features/persona/lib/persona-display';
import { formatConversationDate } from '@/lib/conversation-stats';
import { cn } from '@/lib/utils';
import {
  INTERVIEW_THEME,
  audienceStyleForPersona,
  conversationPersonaIds,
  conversationTrackKey,
  groupTrackKey,
  resolveConversationStyleForTrack,
  resolveStyleFromPersonaSegments,
  type InterviewStyle,
} from '@/lib/interview-style';
import type { Conversation } from '@/types/chat';
import type { Persona } from '@/types/persona';

interface Props {
  personas: Persona[];
  conversations: Conversation[];
  error: string | null;
  selectedPersonaIds: string[];
  activeInterviewStyle: InterviewStyle;
  activeConversationId: string | null;
  onSelect: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNew: (style: InterviewStyle, personaIds: string[]) => void;
  onTrackSelect?: (personaIds: string[], style: InterviewStyle) => void;
  loadingConversation: boolean;
}

interface TrackEntry {
  key: string;
  personaIds: string[];
  style: InterviewStyle;
  conversations: Conversation[];
}

function singleTrackKey(personaId: string, style: InterviewStyle): string {
  return `${personaId}:${style}`;
}

function resolveConversationTitle(title: string, fallback: string): string {
  return title.trim() || fallback;
}

function convStyle(conv: Conversation, personaMap: Map<string, Persona>): InterviewStyle {
  return resolveConversationStyleForTrack(conv, (id) => personaMap.get(id)?.traits?.segment);
}

function trackKeyForConversation(conv: Conversation, personaMap: Map<string, Persona>): string {
  return conversationTrackKey(conv, (id) => personaMap.get(id)?.traits?.segment) ?? '';
}

function getAnswerPreview(
  conv: Conversation,
  activeId: string | null,
  chatConversationId: string | null,
  assistantPreview: string,
): string {
  const stored = conv.lastAssistantMessage?.trim();
  if (stored) return stored;
  if (conv.id === activeId && conv.id === chatConversationId) {
    return assistantPreview;
  }
  return '';
}

function hasConversationRecord(
  conv: Conversation,
  activeId: string | null,
  chatConversationId: string | null,
  assistantPreview: string,
): boolean {
  if (getAnswerPreview(conv, activeId, chatConversationId, assistantPreview)) return true;
  return Boolean(conv.title.trim());
}

export function ConversationList({
  personas,
  conversations,
  error,
  selectedPersonaIds,
  activeInterviewStyle,
  activeConversationId,
  onSelect,
  onDelete,
  onNew,
  onTrackSelect,
  loadingConversation,
}: Props) {
  const { t, i18n } = useTranslation();
  // Derived, stable values: subscribing to the whole messages array would
  // re-render the sidebar on every streamed chunk.
  const hasChatMessages = useAppSelector(selectHasChatMessages);
  const assistantPreview = useAppSelector(selectSettledAssistantPreview);
  const draftPreview = useAppSelector(selectSettledDraftPreview);
  const chatConversationId = useAppSelector(selectConversationId);
  const draftConversation = useAppSelector(selectDraftConversation);
  const [expandedTrackKey, setExpandedTrackKey] = useState<string | null>(null);
  const [pendingNewStyle, setPendingNewStyle] = useState<InterviewStyle | null>(null);
  const activeTrackRef = useRef<HTMLDivElement | null>(null);

  const recordedConversations = useMemo(
    () =>
      conversations.filter((conv) =>
        hasConversationRecord(conv, activeConversationId, chatConversationId, assistantPreview)
        // A brand-new draft conversation has no title/preview yet; keep its row.
        || (conv.id === activeConversationId && conv.id === chatConversationId && hasChatMessages)),
    [conversations, activeConversationId, chatConversationId, assistantPreview, hasChatMessages],
  );

  const personaMap = useMemo(() => {
    const map = new Map<string, Persona>();
    for (const p of personas) map.set(p.id, p);
    return map;
  }, [personas]);

  const tracks = useMemo(() => {
    const map = new Map<string, TrackEntry>();
    for (const conv of recordedConversations) {
      const ids = conversationPersonaIds(conv).filter((id) => personaMap.has(id));
      if (ids.length === 0) continue;
      const style = convStyle(conv, personaMap);
      const key = trackKeyForConversation({ ...conv, personaIds: ids }, personaMap);
      const entry = map.get(key) ?? { key, personaIds: ids, style, conversations: [] };
      entry.conversations.push(conv);
      map.set(key, entry);
    }
    for (const entry of map.values()) {
      entry.conversations.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
    }
    return Array.from(map.values())
      .filter((entry) => entry.personaIds.some((id) => personaMap.has(id)))
      .sort((a, b) => {
        const aName = a.personaIds.map((id) => personaMap.get(id)?.name ?? '').join(', ');
        const bName = b.personaIds.map((id) => personaMap.get(id)?.name ?? '').join(', ');
        return aName.localeCompare(bName);
      });
  }, [recordedConversations, personaMap]);

  const activeTrackKey = useMemo(() => {
    if (selectedPersonaIds.length === 0) return null;
    const style =
      resolveStyleFromPersonaSegments(
        selectedPersonaIds,
        (id) => personaMap.get(id)?.traits?.segment,
      ) ?? activeInterviewStyle;
    if (selectedPersonaIds.length > 1) {
      return groupTrackKey(selectedPersonaIds, style);
    }
    return singleTrackKey(selectedPersonaIds[0], style);
  }, [selectedPersonaIds, activeInterviewStyle, personaMap]);

  useEffect(() => {
    if (activeTrackKey) {
      setExpandedTrackKey(activeTrackKey);
    }
  }, [activeTrackKey]);

  useEffect(() => {
    activeTrackRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [activeTrackKey]);

  // Stable identity so the prefetch effect does not re-run on every render.
  const getSegment = useCallback(
    (id: string) => personaMap.get(id)?.traits?.segment,
    [personaMap],
  );

  useConversationPreviewPrefetch(recordedConversations, expandedTrackKey, getSegment);

  const visibleDraftConversation =
    draftConversation && !chatConversationId
      ? draftConversation
      : null;

  const draftTrackKey = visibleDraftConversation
    ? (visibleDraftConversation.personaIds.length > 1
      ? groupTrackKey(visibleDraftConversation.personaIds, visibleDraftConversation.style)
      : singleTrackKey(visibleDraftConversation.personaIds[0], visibleDraftConversation.style))
    : null;

  const toggleTrack = (key: string) => {
    setExpandedTrackKey((prev) => (prev === key ? null : key));
  };

  const handleSelect = async (id: string) => {
    if (activeConversationId === id) return;
    await onSelect(id);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await onDelete(id);
  };

  const renderTrackAvatars = (trackPersonaIds: string[], style: InterviewStyle) => {
    const trackPersonas = trackPersonaIds
      .map((id) => personaMap.get(id))
      .filter((p): p is Persona => Boolean(p));

    if (trackPersonas.length === 1) {
      return (
        <PersonaAvatar
          persona={trackPersonas[0]}
          size="history"
          audience={audienceStyleForPersona(trackPersonas[0], style)}
        />
      );
    }

    const visible = trackPersonas.slice(0, 2);
    const extra = trackPersonas.length - 2;

    return (
      <div className="relative flex h-11 w-11 shrink-0 items-center">
        {visible.map((persona, i) => (
          <div
            key={persona.id}
            className="absolute"
            style={{ left: i * 14, zIndex: visible.length - i }}
          >
            <PersonaAvatar
              persona={persona}
              size="sm"
              audience={audienceStyleForPersona(persona, style)}
            />
          </div>
        ))}
        {extra > 0 && (
          <span
            className="absolute -bottom-0.5 -right-0.5 z-10 flex h-4 min-w-4 items-center justify-center rounded-full bg-muted px-1 text-[9px] font-medium text-muted-foreground"
          >
            +{extra}
          </span>
        )}
      </div>
    );
  };

  const renderTrackRow = (track: TrackEntry) => {
    const { key, personaIds: trackPersonaIds, style, conversations: trackConversations } = track;
    const trackPersonas = trackPersonaIds
      .map((id) => personaMap.get(id))
      .filter((p): p is Persona => Boolean(p));
    if (trackPersonas.length === 0) return null;

    const isExpanded = expandedTrackKey === key;
    const isActiveTrack = activeTrackKey === key;
    const isDraftTrack = draftTrackKey === key;
    const latest = trackConversations[0];
    const isGroup = trackPersonaIds.length > 1;
    const displayName = trackPersonas.map((p) => p.name).join(', ');

    return (
      <div
        key={key}
        ref={isActiveTrack ? activeTrackRef : undefined}
        data-interview-style={style}
      >
        <button
          type="button"
          onClick={() => {
            onTrackSelect?.(trackPersonaIds, style);
            toggleTrack(key);
          }}
          className={cn(
            'group flex h-[75px] w-full items-center gap-3 px-4 text-left transition-colors',
            isActiveTrack ? 'bg-sidebar-active' : 'hover:bg-sidebar-hover',
          )}
        >
          {renderTrackAvatars(trackPersonaIds, style)}

          <div className="flex min-w-0 flex-1 flex-col justify-center">
            <p className="truncate text-[16px] font-semibold leading-tight">
              {isGroup ? t('chat.groupTrackTitle', { count: trackPersonaIds.length }) : trackPersonas[0]?.name}
            </p>
            <p className="mt-0.5 line-clamp-2 min-h-[1.25em] text-[10px] leading-snug text-muted-foreground">
              {isGroup ? displayName : (personaDisplayDescription(trackPersonas[0], i18n.language) || t('chat.defaultPersona'))}
            </p>
            <p className="mt-0.5 text-[10px] text-foreground">
              {latest ? formatConversationDate(latest.updatedAt) : '\u00A0'}
            </p>
          </div>

          {isExpanded ? (
            <ChevronDown className="h-4 w-4 shrink-0 self-center text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 self-center text-muted-foreground" />
          )}
        </button>

        {isExpanded && (trackConversations.length > 0 || isDraftTrack) && (
          <div className="w-full">
            {isDraftTrack && (
              <div
                className={cn(
                  'flex min-h-[64px] w-full items-center gap-2 px-4 py-2 text-left',
                  'bg-sidebar-highlight',
                )}
              >
                <span className="w-11 shrink-0 self-center text-center text-[10px] text-muted-foreground">
                  {'\u00A0'}
                </span>
                <div className="flex min-w-0 flex-1 flex-col justify-center">
                  <p className="truncate text-[10px] font-medium italic text-muted-foreground">
                    {t('chat.newConversation')}
                  </p>
                  <p className="mt-0.5 line-clamp-2 min-h-[2.5em] text-[10px] leading-snug text-muted-foreground">
                    {draftPreview || '\u00A0'}
                  </p>
                </div>
              </div>
            )}
            {trackConversations.map((conv) => {
              const isActive = activeConversationId === conv.id;
              const isLoadingActive = loadingConversation && isActive;
              const conversationTitle = resolveConversationTitle(conv.title, t('chat.newConversation'));
              const answerPreview = getAnswerPreview(
                conv,
                activeConversationId,
                chatConversationId,
                assistantPreview,
              );
              return (
                <div
                  key={conv.id}
                  className={cn(
                    'group/session flex min-h-[64px] w-full items-center gap-2 px-4 py-2 text-left transition-colors',
                    isActive ? 'bg-sidebar-highlight' : 'hover:bg-sidebar-hover',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => handleSelect(conv.id)}
                    disabled={isLoadingActive}
                    className={cn(
                      'flex min-w-0 flex-1 items-center gap-2 text-left transition-colors',
                      isLoadingActive && 'opacity-60 cursor-wait',
                    )}
                  >
                    <span className="w-11 shrink-0 self-center text-center text-[10px] text-foreground">
                      {formatConversationDate(conv.updatedAt)}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col justify-center">
                      <p className="truncate text-[10px] font-medium" title={conversationTitle}>
                        {conversationTitle}
                      </p>
                      <p className="mt-0.5 line-clamp-2 min-h-[2.5em] text-[10px] leading-snug text-muted-foreground">
                        {answerPreview || '\u00A0'}
                      </p>
                    </div>
                  </button>
                  {isLoadingActive ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin mt-1" />
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, conv.id)}
                      className="p-1 rounded-md opacity-0 group-hover/session:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-all shrink-0"
                      aria-label={t('chat.deleteConversation')}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const visibleTracks = useMemo(() => {
    const list = [...tracks];
    if (visibleDraftConversation && draftTrackKey) {
      const draftIds = visibleDraftConversation.personaIds.filter((id) => personaMap.has(id));
      if (draftIds.length > 0) {
        const exists = list.some((t) => t.key === draftTrackKey);
        if (!exists) {
          list.unshift({
            key: draftTrackKey,
            personaIds: draftIds,
            style: visibleDraftConversation.style,
            conversations: [],
          });
        }
      }
    }
    return list;
  }, [tracks, visibleDraftConversation, draftTrackKey, personaMap]);

  const b2bTheme = INTERVIEW_THEME.interview_b2b;
  const b2cTheme = INTERVIEW_THEME.interview_b2c;

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar">
      <div className="px-4 pt-5 pb-3 shrink-0">
        <h2 className="text-lg font-bold text-foreground">{t('chat.chatsTitle')}</h2>
        <div className="mt-4 grid w-full grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setPendingNewStyle('interview_b2b')}
            className="flex h-[46px] items-center justify-center gap-1.5 rounded-[5px] border bg-background px-2 text-xs font-medium hover:bg-sidebar-hover transition-colors"
            style={{ borderColor: b2bTheme.border, color: b2bTheme.solid }}
          >
            <Briefcase className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('chat.newB2BChat')}</span>
          </button>
          <button
            type="button"
            onClick={() => setPendingNewStyle('interview_b2c')}
            className="flex h-[46px] items-center justify-center gap-1.5 rounded-[5px] border bg-background px-2 text-xs font-medium hover:bg-sidebar-hover transition-colors"
            style={{ borderColor: b2cTheme.border, color: b2cTheme.solid }}
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('chat.newB2CChat')}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-none pb-3">
        {error && (
          <div className="px-4 pb-2">
            <ErrorMessage message={error} />
          </div>
        )}

        {visibleTracks.length === 0 && (
          <p className="px-4 py-2 text-xs text-muted-foreground">{t('chat.historyEmptyHint')}</p>
        )}

        {visibleTracks.map((track) => renderTrackRow(track))}
      </div>

      <NewChatPersonaModal
        open={pendingNewStyle !== null}
        style={pendingNewStyle ?? 'interview_b2b'}
        personas={personas}
        onClose={() => setPendingNewStyle(null)}
        onSelect={(personaIds) => {
          if (!pendingNewStyle) return;
          onNew(pendingNewStyle, personaIds);
          setPendingNewStyle(null);
        }}
      />
    </div>
  );
}
