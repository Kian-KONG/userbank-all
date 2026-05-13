import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquarePlus, Trash2, Loader2 } from 'lucide-react';
import { useConversationStore } from '@/stores/conversation';
import { cn } from '@/lib/utils';

interface Props {
  collapsed: boolean;
  onSelect: (id: string) => Promise<void>;
  onNew: () => void;
  loadingConversation: boolean;
}

export function ConversationList({ collapsed, onSelect, onNew, loadingConversation }: Props) {
  const { t } = useTranslation();
  const { conversations, loading, activeId, fetchConversations, deleteConversation } = useConversationStore();

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  if (collapsed) return null;

  const handleSelect = async (id: string) => {
    if (loadingConversation || activeId === id) return;
    await onSelect(id);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    await deleteConversation(id);
  };

  const formatTitle = (title: string) => {
    const trimmed = title.trim();
    return trimmed.length > 30 ? trimmed.slice(0, 30) + '...' : trimmed || t('chat.newConversation');
  };

  return (
    <div className="flex flex-col min-h-0 border-t border-border">
      <div className="px-2 pt-2 pb-1">
        <button
          onClick={onNew}
          className="flex items-center gap-2 w-full px-3 py-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        >
          <MessageSquarePlus className="h-4 w-4 shrink-0" />
          {t('chat.newChat')}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
        {loading && conversations.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('common.loading')}</p>
        )}

        {!loading && conversations.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">{t('chat.noConversations')}</p>
        )}

        {conversations.map((conv) => (
          <button
            key={conv.id}
            onClick={() => handleSelect(conv.id)}
            disabled={loadingConversation}
            className={cn(
              'group flex items-center w-full px-3 py-2 rounded-md text-sm text-left transition-colors',
              activeId === conv.id
                ? 'bg-primary/15 text-primary'
                : 'text-muted-foreground hover:text-foreground hover:bg-accent',
              loadingConversation && 'opacity-60 cursor-not-allowed',
            )}
          >
            {loadingConversation && activeId === conv.id ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 shrink-0 animate-spin" />
            ) : null}
            <span className="flex-1 truncate">{formatTitle(conv.title)}</span>
            <button
              onClick={(e) => handleDelete(e, conv.id)}
              className="ml-1 p-0.5 rounded opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-all"
              aria-label={t('chat.deleteConversation')}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </button>
        ))}
      </div>
    </div>
  );
}
