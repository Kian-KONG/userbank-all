import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router-dom';
import { MessageSquare, Bot, Package, Database, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { ConversationList } from '@/features/chat/components/ConversationList';
import { useConversationStore } from '@/stores/conversation';
import { useChatStore } from '@/stores/chat';
import { ROUTES } from '@/constants';

interface Props {
  collapsed: boolean;
  onToggle: () => void;
}

export function Sidebar({ collapsed, onToggle }: Props) {
  const { t } = useTranslation();
  const location = useLocation();
  const isChatRoute = location.pathname === ROUTES.CHAT || location.pathname === '/';

  const { loadConversation, setActive } = useConversationStore();
  const { loadConversation: loadChatMsgs, clearMessages } = useChatStore();
  const loadingConversation = useConversationStore((s) => s.loadingConversation);

  const handleChatSelect = async (id: string) => {
    const msgs = await loadConversation(id);
    loadChatMsgs(msgs, id);
  };

  const handleChatNew = () => {
    clearMessages();
    setActive(null);
  };

  const navItems = [
    { to: ROUTES.CHAT, label: t('nav.chat'), icon: MessageSquare },
    { to: ROUTES.PERSONA, label: t('nav.persona'), icon: Bot },
    { to: ROUTES.PRODUCT, label: t('nav.product'), icon: Package },
    { to: ROUTES.KNOWLEDGE, label: t('nav.knowledge'), icon: Database },
  ];

  return (
    <aside
      className={cn(
        'border-r border-border bg-card shrink-0 flex flex-col transition-all duration-200',
        collapsed ? 'w-14' : 'w-56',
      )}
    >
      <div
        className={cn(
          'border-b border-border flex items-center',
          collapsed ? 'justify-center px-1 py-4' : 'justify-between px-4 py-5',
        )}
      >
        <div className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="Logo" className="h-6 w-6 shrink-0 rounded-sm" />
          {!collapsed && (
            <h1 className="text-sm font-bold tracking-tight">{t('app.title')}</h1>
          )}
        </div>
        {!collapsed && (
          <button
            onClick={onToggle}
            className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className={cn('px-2 py-3 space-y-0.5', isChatRoute && !collapsed ? '' : 'flex-1')}>
        {collapsed && (
          <button
            onClick={onToggle}
            className="w-full flex items-center justify-center py-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mb-1"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 py-2 rounded-md text-sm font-medium transition-colors',
                collapsed ? 'justify-center px-2' : 'px-3',
                isActive
                  ? 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed && label}
          </NavLink>
        ))}
      </nav>

      {isChatRoute && (
        <div className="flex-1 min-h-0">
          <ConversationList
            collapsed={collapsed}
            onSelect={handleChatSelect}
            onNew={handleChatNew}
            loadingConversation={loadingConversation}
          />
        </div>
      )}

      <div className={cn('border-t border-border', collapsed ? 'px-1 py-3 flex flex-col items-center gap-2' : 'px-4 py-3 space-y-2')}>
        <div className={cn(collapsed ? 'flex flex-col items-center gap-2' : 'flex items-center justify-between')}>
          <LanguageSwitcher collapsed={collapsed} />
          <ThemeToggle />
        </div>
        {!collapsed && (
          <p className="text-[11px] text-muted-foreground">{t('app.version')}</p>
        )}
      </div>
    </aside>
  );
}
