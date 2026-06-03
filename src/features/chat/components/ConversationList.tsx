import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquarePlus, Trash2, Loader2 } from 'lucide-react';
import { useConversationStore } from '@/stores/conversation';
import { usePersonaStore } from '@/stores/persona';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { avatarColor, avatarInitials } from '@/lib/avatar-utils';
import { cn } from '@/lib/utils';
import type { Persona } from '@/types/persona';

interface Props {
  onSelect: (id: string) => Promise<void>;
  onNew: () => void;
  loadingConversation: boolean;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function ConversationList({ onSelect, onNew, loadingConversation }: Props) {
  const { t } = useTranslation();
  const { conversations, loading, activeId, fetchConversations, deleteConversation } =
    useConversationStore();
  const { personas, fetchPersonas } = usePersonaStore();

  useEffect(() => {
    fetchConversations();
    fetchPersonas();
  }, [fetchConversations, fetchPersonas]);

  const personaMap = useMemo(() => {
    const map = new Map<string, Persona>();
    for (const p of personas) map.set(p.id, p);
    return map;
  }, [personas]);

  const handleSelect = async (id: string) => {
    if (loadingConversation || activeId === id) return;
    await onSelect(id);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await deleteConversation(id);
  };

  const formatPreview = (title: string) => {
    const trimmed = title.trim();
    return trimmed.length > 48 ? trimmed.slice(0, 48) + '...' : trimmed || t('chat.newConversation');
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-sidebar">
      <div className="px-3 pt-3 pb-2 shrink-0">
        <button
          onClick={onNew}
          className="flex items-center gap-2 w-full px-3 py-2.5 rounded-md text-sm font-medium text-foreground bg-sidebar-icon hover:bg-sidebar-hover transition-colors"
        >
          <MessageSquarePlus className="h-4 w-4 shrink-0" />
          {t('chat.newChat')}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-none px-2 pb-2 space-y-1">
        {loading && conversations.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('common.loading')}</p>
        )}

        {!loading && conversations.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('chat.noConversations')}</p>
        )}

        {conversations.map((conv) => {
          const persona = conv.personaId ? personaMap.get(conv.personaId) : null;
          const color = persona ? avatarColor(persona.name) : 'var(--color-bg-avatar)';
          const isActive = activeId === conv.id;

          return (
            <button
              key={conv.id}
              onClick={() => handleSelect(conv.id)}
              disabled={loadingConversation}
              className={cn(
                'group flex items-start w-full gap-3 px-3 py-3 rounded-md text-left transition-colors',
                isActive
                  ? 'bg-sidebar-active'
                  : 'hover:bg-sidebar-hover',
                loadingConversation && 'opacity-60 cursor-not-allowed',
              )}
            >
              <Avatar className="h-10 w-10 shrink-0 border-2 border-white">
                {persona?.avatar ? (
                  <AvatarImage src={persona.avatar} alt={persona.name} />
                ) : null}
                <AvatarFallback
                  className="text-xs font-semibold"
                  style={{ backgroundColor: color, color: '#fff' }}
                >
                  {persona ? avatarInitials(persona.name) : '?'}
                </AvatarFallback>
              </Avatar>

              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold truncate text-foreground">
                    {persona?.name ?? t('chat.newConversation')}
                  </span>
                  <span className="text-xs shrink-0 text-muted-foreground">
                    {formatTime(conv.updatedAt)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground truncate mt-0.5">
                  {formatPreview(conv.title)}
                </p>
              </div>

              {loadingConversation && isActive ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin mt-1" />
              ) : (
                <button
                  onClick={(e) => handleDelete(e, conv.id)}
                  className="p-1 rounded-md opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-all shrink-0 mt-0.5"
                  aria-label={t('chat.deleteConversation')}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
