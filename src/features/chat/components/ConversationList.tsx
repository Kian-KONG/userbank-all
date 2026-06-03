import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Briefcase, ChevronDown, ChevronRight, ShoppingBag, Trash2, Loader2 } from 'lucide-react';
import { useConversationStore } from '@/stores/conversation';
import { usePersonaStore } from '@/stores/persona';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { avatarColor, avatarInitials } from '@/lib/avatar-utils';
import { cn } from '@/lib/utils';
import type { Conversation } from '@/types/chat';
import type { Persona } from '@/types/persona';

interface Props {
  selectedPersonaId: string;
  onSelect: (id: string) => Promise<void>;
  onNew: (style: 'interview_b2b' | 'interview_b2c') => void;
  onPersonaSelect?: (personaId: string) => void;
  loadingConversation: boolean;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatPreview(title: string, fallback: string): string {
  const trimmed = title.trim();
  return trimmed.length > 42 ? `${trimmed.slice(0, 42)}...` : trimmed || fallback;
}

function PersonaBadge({ label }: { label: 'B' | 'C' }) {
  return (
    <span
      className={cn(
        'absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2 border-white text-[9px] font-bold inline-flex items-center justify-center text-on-dark',
        label === 'B' ? 'bg-[var(--color-brand-secondary)]' : 'bg-primary',
      )}
    >
      {label}
    </span>
  );
}

export function ConversationList({
  selectedPersonaId,
  onSelect,
  onNew,
  onPersonaSelect,
  loadingConversation,
}: Props) {
  const { t } = useTranslation();
  const { conversations, loading, activeId, fetchConversations, deleteConversation } =
    useConversationStore();
  const { personas, fetchPersonas } = usePersonaStore();
  const [expandedPersonas, setExpandedPersonas] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchConversations();
    fetchPersonas();
  }, [fetchConversations, fetchPersonas]);

  useEffect(() => {
    if (selectedPersonaId) {
      setExpandedPersonas((prev) => new Set(prev).add(selectedPersonaId));
    }
  }, [selectedPersonaId]);

  const personaMap = useMemo(() => {
    const map = new Map<string, Persona>();
    for (const p of personas) map.set(p.id, p);
    return map;
  }, [personas]);

  const grouped = useMemo(() => {
    const map = new Map<string, Conversation[]>();
    for (const conv of conversations) {
      const key = conv.personaId ?? 'unknown';
      const list = map.get(key) ?? [];
      list.push(conv);
      map.set(key, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }
    return map;
  }, [conversations]);

  const personaGroups = useMemo(() => {
    const ids = new Set<string>();
    if (selectedPersonaId) ids.add(selectedPersonaId);
    for (const conv of conversations) {
      if (conv.personaId) ids.add(conv.personaId);
    }
    return Array.from(ids)
      .map((id) => ({ persona: personaMap.get(id), conversations: grouped.get(id) ?? [] }))
      .filter((g) => g.persona)
      .sort((a, b) => (a.persona!.name > b.persona!.name ? 1 : -1));
  }, [selectedPersonaId, conversations, personaMap, grouped]);

  const togglePersona = (personaId: string) => {
    setExpandedPersonas((prev) => {
      const next = new Set(prev);
      if (next.has(personaId)) next.delete(personaId);
      else next.add(personaId);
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

  const renderPersonaRow = (persona: Persona, personaConversations: Conversation[]) => {
    const isExpanded = expandedPersonas.has(persona.id);
    const isSelectedPersona = persona.id === selectedPersonaId;
    const color = avatarColor(persona.name);
    const latest = personaConversations[0];

    return (
      <div key={persona.id} className="space-y-0.5">
        <button
          type="button"
          onClick={() => {
            if (persona.id !== selectedPersonaId) {
              onPersonaSelect?.(persona.id);
              setExpandedPersonas((prev) => new Set(prev).add(persona.id));
            } else {
              togglePersona(persona.id);
            }
          }}
          className={cn(
            'group flex w-full items-start gap-3 rounded-md px-3 py-3 text-left transition-colors',
            isSelectedPersona ? 'bg-sidebar-active' : 'hover:bg-sidebar-hover',
          )}
        >
          <div className="relative shrink-0">
            <Avatar className="h-11 w-11 border-2 border-white">
              {persona.avatar ? <AvatarImage src={persona.avatar} alt={persona.name} /> : null}
              <AvatarFallback
                className="text-xs font-semibold"
                style={{ backgroundColor: color, color: '#fff' }}
              >
                {avatarInitials(persona.name)}
              </AvatarFallback>
            </Avatar>
            <PersonaBadge label={isSelectedPersona ? 'C' : 'B'} />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{persona.name}</p>
                <p className="text-xs text-muted-foreground truncate mt-0.5">
                  {persona.description || persona.traits?.identity || t('chat.defaultPersona')}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {latest && (
                  <span className="text-xs text-muted-foreground">{formatDate(latest.updatedAt)}</span>
                )}
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
              </div>
            </div>
          </div>
        </button>

        {isExpanded && personaConversations.length > 0 && (
          <div className="ml-5 mr-1 space-y-0.5 border-l border-border/60 pl-3">
            {personaConversations.map((conv) => {
              const isActive = activeId === conv.id;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => handleSelect(conv.id)}
                  disabled={loadingConversation}
                  className={cn(
                    'group/session flex w-full items-start gap-2 rounded-md px-3 py-2.5 text-left transition-colors',
                    isActive ? 'bg-sidebar-highlight' : 'hover:bg-sidebar-hover',
                    loadingConversation && 'opacity-60 cursor-not-allowed',
                  )}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium truncate">
                        {formatPreview(conv.title, t('chat.newConversation'))}
                      </span>
                      <span className="text-xs shrink-0 text-muted-foreground">
                        {formatDate(conv.updatedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {formatPreview(conv.title, t('chat.sessionPreview'))}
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
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar">
      <div className="px-4 pt-5 pb-3 shrink-0">
        <h2 className="text-lg font-bold text-foreground">{t('chat.chatsTitle')}</h2>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onNew('interview_b2b')}
            disabled={!selectedPersonaId}
            className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2 py-2.5 text-xs font-medium text-primary hover:bg-sidebar-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Briefcase className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('chat.newB2BChat')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNew('interview_b2c')}
            disabled={!selectedPersonaId}
            className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2 py-2.5 text-xs font-medium text-primary hover:bg-sidebar-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{t('chat.newB2CChat')}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-none px-2 pb-3 space-y-1">
        {loading && conversations.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('common.loading')}</p>
        )}

        {!loading && personaGroups.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('chat.noConversations')}</p>
        )}

        {personaGroups.map(({ persona, conversations: convs }) =>
          persona ? renderPersonaRow(persona, convs) : null,
        )}
      </div>
    </div>
  );
}
