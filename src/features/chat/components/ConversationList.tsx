import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Briefcase, ChevronDown, ChevronRight, ShoppingBag, Trash2, Loader2 } from 'lucide-react';
import { useConversationStore } from '@/stores/conversation';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/persona';
import { apiClient } from '@/services/api-client';
import { ErrorMessage } from '@/components/ErrorMessage';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { cn } from '@/lib/utils';
import {
  INTERVIEW_STYLES,
  INTERVIEW_THEME,
  resolveConversationStyle,
  type InterviewStyle,
} from '@/lib/interview-style';
import type { Conversation } from '@/types/chat';
import type { Persona } from '@/types/persona';

interface Props {
  selectedPersonaId: string;
  activeInterviewStyle: InterviewStyle;
  onSelect: (id: string) => Promise<void>;
  onNew: (style: InterviewStyle) => void;
  onTrackSelect?: (personaId: string, style: InterviewStyle) => void;
  loadingConversation: boolean;
}

function trackKey(personaId: string, style: InterviewStyle): string {
  return `${personaId}:${style}`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatTitle(title: string, fallback: string): string {
  const trimmed = title.trim();
  return trimmed.length > 42 ? `${trimmed.slice(0, 42)}...` : trimmed || fallback;
}

function convStyle(conv: Conversation): InterviewStyle {
  return resolveConversationStyle(conv.id, conv.styleId);
}

function getAnswerPreview(
  conv: Conversation,
  activeId: string | null,
  chatConversationId: string | null,
  chatMessages: { role: string; content: string }[],
): string {
  const stored = conv.lastAssistantMessage?.trim();
  if (stored) return stored;
  if (conv.id === activeId && conv.id === chatConversationId) {
    const lastAssistant = [...chatMessages].reverse().find((m) => m.role === 'assistant');
    return lastAssistant?.content.trim() ?? '';
  }
  return '';
}

export function ConversationList({
  selectedPersonaId,
  activeInterviewStyle,
  onSelect,
  onNew,
  onTrackSelect,
  loadingConversation,
}: Props) {
  const { t } = useTranslation();
  const { conversations, loading, error, activeId, fetchConversations, deleteConversation } =
    useConversationStore();
  const { personas, fetchPersonas } = usePersonaStore();
  const chatMessages = useChatStore((s) => s.messages);
  const chatConversationId = useChatStore((s) => s.conversationId);
  const [expandedTracks, setExpandedTracks] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchConversations();
    fetchPersonas();
  }, [fetchConversations, fetchPersonas]);

  useEffect(() => {
    if (selectedPersonaId) {
      setExpandedTracks((prev) => new Set(prev).add(trackKey(selectedPersonaId, activeInterviewStyle)));
    }
  }, [selectedPersonaId, activeInterviewStyle]);

  useEffect(() => {
    if (expandedTracks.size === 0) return;

    let cancelled = false;
    const prefetchAnswerPreviews = async () => {
      const { conversations, patchConversation } = useConversationStore.getState();
      const missing = conversations.filter((conv) => {
        if (!conv.personaId || conv.lastAssistantMessage?.trim()) return false;
        const style = convStyle(conv);
        return expandedTracks.has(trackKey(conv.personaId, style));
      });

      for (const conv of missing) {
        if (cancelled) return;
        try {
          const msgs = await apiClient.getConversationMessages(conv.id);
          const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
          const content = lastAssistant?.content.trim();
          if (content) {
            patchConversation(conv.id, { lastAssistantMessage: content });
          }
        } catch {
          /* ignore preview fetch errors */
        }
      }
    };

    prefetchAnswerPreviews();
    return () => {
      cancelled = true;
    };
  }, [expandedTracks, conversations]);

  const personaMap = useMemo(() => {
    const map = new Map<string, Persona>();
    for (const p of personas) map.set(p.id, p);
    return map;
  }, [personas]);

  const groupedByPersonaAndStyle = useMemo(() => {
    const map = new Map<string, Conversation[]>();
    for (const conv of conversations) {
      if (!conv.personaId) continue;
      const style = convStyle(conv);
      const key = trackKey(conv.personaId, style);
      const list = map.get(key) ?? [];
      list.push(conv);
      map.set(key, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }
    return map;
  }, [conversations]);

  const personaIds = useMemo(() => {
    const ids = new Set<string>();
    if (selectedPersonaId) ids.add(selectedPersonaId);
    for (const conv of conversations) {
      if (conv.personaId) ids.add(conv.personaId);
    }
    return Array.from(ids)
      .map((id) => personaMap.get(id))
      .filter((p): p is Persona => Boolean(p))
      .sort((a, b) => (a.name > b.name ? 1 : -1));
  }, [selectedPersonaId, conversations, personaMap]);

  const toggleTrack = (key: string) => {
    setExpandedTracks((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelect = async (id: string) => {
    if (loadingConversation || activeId === id) return;
    await onSelect(id);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await deleteConversation(id);
  };

  const renderTrackRow = (persona: Persona, style: InterviewStyle) => {
    const key = trackKey(persona.id, style);
    const trackConversations = groupedByPersonaAndStyle.get(key) ?? [];
    const isExpanded = expandedTracks.has(key);
    const isActiveTrack =
      persona.id === selectedPersonaId && style === activeInterviewStyle;
    const theme = INTERVIEW_THEME[style];
    const latest = trackConversations[0];

    return (
      <div key={key}>
        <button
          type="button"
          onClick={() => {
            onTrackSelect?.(persona.id, style);
            if (isActiveTrack) {
              toggleTrack(key);
            } else {
              setExpandedTracks((prev) => new Set(prev).add(key));
            }
          }}
          className={cn(
            'group flex h-[75px] w-full items-center gap-3 px-0 text-left transition-colors',
            isActiveTrack ? 'bg-sidebar-active' : 'hover:bg-sidebar-hover',
          )}
        >
          <PersonaAvatar persona={persona} size="sm" audience={style} />

          <div className="flex min-w-0 flex-1 flex-col justify-center">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 flex-1 truncate text-sm font-semibold">{persona.name}</p>
              {isExpanded ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
            </div>
            <p className="mt-0.5 line-clamp-2 min-h-[1.25em] text-xs leading-snug text-muted-foreground">
              {persona.description || persona.traits?.identity || t('chat.defaultPersona')}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {latest ? formatDate(latest.updatedAt) : '\u00A0'}
            </p>
          </div>
        </button>

        {isExpanded && (
          <div className="w-full">
            {trackConversations.length === 0 ? (
              <button
                type="button"
                onClick={() => onNew(style)}
                className="flex h-[64px] w-full items-center px-0 text-left text-xs hover:bg-sidebar-hover transition-colors"
                style={{ color: theme.solid }}
              >
                {style === 'interview_b2b' ? t('chat.newB2BChat') : t('chat.newB2CChat')}
              </button>
            ) : (
              trackConversations.map((conv) => {
                const isActive = activeId === conv.id;
                const answerPreview = getAnswerPreview(
                  conv,
                  activeId,
                  chatConversationId,
                  chatMessages,
                );
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelect(conv.id)}
                    disabled={loadingConversation}
                    className={cn(
                      'group/session flex min-h-[64px] w-full items-center gap-2 p-2 text-left transition-colors',
                      isActive ? 'bg-sidebar-highlight' : 'hover:bg-sidebar-hover',
                      loadingConversation && 'opacity-60 cursor-not-allowed',
                    )}
                  >
                    <span className="w-11 shrink-0 self-center text-center text-xs text-muted-foreground">
                      {formatDate(conv.updatedAt)}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col justify-center">
                      <p className="truncate text-sm font-medium">
                        {formatTitle(conv.title, t('chat.newConversation'))}
                      </p>
                      <p className="mt-0.5 line-clamp-2 min-h-[2.5em] text-xs leading-snug text-muted-foreground">
                        {answerPreview || '\u00A0'}
                      </p>
                    </div>
                    {loadingConversation && isActive ? (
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
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>
    );
  };

  const b2bTheme = INTERVIEW_THEME.interview_b2b;
  const b2cTheme = INTERVIEW_THEME.interview_b2c;

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar">
      <div className="px-4 pt-5 pb-3 shrink-0">
        <h2 className="text-lg font-bold text-foreground">{t('chat.chatsTitle')}</h2>
        <div className="mt-4 grid w-full grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onNew('interview_b2b')}
            disabled={!selectedPersonaId}
            className="flex h-[46px] items-center justify-center gap-1.5 rounded-[5px] border bg-background px-2 text-xs font-medium hover:bg-sidebar-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ borderColor: b2bTheme.border, color: b2bTheme.solid }}
          >
            <Briefcase className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('chat.newB2BChat')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNew('interview_b2c')}
            disabled={!selectedPersonaId}
            className="flex h-[46px] items-center justify-center gap-1.5 rounded-[5px] border bg-background px-2 text-xs font-medium hover:bg-sidebar-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ borderColor: b2cTheme.border, color: b2cTheme.solid }}
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('chat.newB2CChat')}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-none pb-3">
        {error && <div className="px-3 pb-2"><ErrorMessage message={error} /></div>}

        {loading && conversations.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('common.loading')}</p>
        )}

        {!loading && personaIds.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('chat.noConversations')}</p>
        )}

        {personaIds.map((persona) => (
          <div key={persona.id}>
            {INTERVIEW_STYLES.map((style) => renderTrackRow(persona, style))}
          </div>
        ))}
      </div>
    </div>
  );
}
