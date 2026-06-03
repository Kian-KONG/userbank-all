import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router-dom';
import {
  BookOpen,
  Bot,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  MessageSquare,
  Settings,
  Star,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/constants';
import { useSidebarStore } from '@/stores/sidebar';

function isHomePath(pathname: string): boolean {
  return pathname === ROUTES.PERSONA || pathname === `${ROUTES.PERSONA}/`;
}

function isChatPath(pathname: string): boolean {
  return pathname.startsWith('/persona/chat');
}

function isPoolPath(pathname: string): boolean {
  return pathname.startsWith('/persona/pool');
}

function isProductPath(pathname: string): boolean {
  return pathname.startsWith('/product');
}

function isKnowledgePath(pathname: string): boolean {
  return pathname.startsWith('/knowledge');
}

function isSettingsPath(pathname: string): boolean {
  return pathname.startsWith('/persona/management');
}

export function AppNavSidebar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { collapsed, toggle } = useSidebarStore();

  const navItems = [
    {
      to: ROUTES.PERSONA,
      label: t('nav.home'),
      icon: Star,
      isActive: isHomePath(pathname),
    },
    {
      to: ROUTES.PERSONA_CHAT,
      label: t('nav.chats'),
      icon: MessageSquare,
      isActive: isChatPath(pathname),
    },
    {
      to: ROUTES.PRODUCT,
      label: t('nav.productIdeas'),
      icon: Lightbulb,
      isActive: isProductPath(pathname),
    },
    {
      to: ROUTES.PERSONA_POOL,
      label: t('nav.personaLibrary'),
      icon: Users,
      isActive: isPoolPath(pathname),
    },
    {
      to: ROUTES.KNOWLEDGE,
      label: t('nav.knowledgeLibrary'),
      icon: BookOpen,
      isActive: isKnowledgePath(pathname),
    },
  ];

  return (
    <aside
      className={cn(
        'shrink-0 flex flex-col border-r border-border bg-sidebar transition-[width] duration-200 ease-in-out',
        collapsed ? 'w-14' : 'w-56',
      )}
    >
      <div
        className={cn(
          'flex items-center border-b border-border shrink-0',
          collapsed ? 'justify-center px-2 py-3' : 'justify-between px-3 py-3',
        )}
      >
        <div className={cn('flex items-center gap-2 min-w-0', collapsed && 'justify-center')}>
          <div className="h-9 w-9 shrink-0 rounded-full bg-primary/15 flex items-center justify-center">
            <Bot className="h-5 w-5 text-primary" />
          </div>
          {!collapsed && (
            <span className="text-sm font-semibold truncate">{t('app.title')}</span>
          )}
        </div>
        {!collapsed && (
          <button
            type="button"
            onClick={toggle}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover hover:text-foreground transition-colors"
            aria-label={t('nav.collapseSidebar')}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <button
          type="button"
          onClick={toggle}
          className="mx-auto mt-2 h-7 w-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover hover:text-foreground transition-colors"
          aria-label={t('nav.expandSidebar')}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}

      <nav className="flex-1 px-2 py-3 space-y-1 overflow-y-auto scrollbar-none">
        {navItems.map(({ to, label, icon: Icon, isActive }) => (
          <NavLink
            key={to}
            to={to}
            title={collapsed ? label : undefined}
            className={cn(
              'flex items-center rounded-md text-sm font-medium transition-colors',
              collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-3 px-3 py-2.5',
              isActive
                ? 'bg-sidebar-active text-foreground'
                : 'text-muted-foreground hover:bg-sidebar-hover hover:text-foreground',
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
            {!collapsed && <span className="truncate">{label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="px-2 pb-3 shrink-0">
        <NavLink
          to={ROUTES.PERSONA_MANAGEMENT}
          title={collapsed ? t('nav.settings') : undefined}
          className={cn(
            'flex items-center rounded-md text-sm font-medium transition-colors',
            collapsed ? 'justify-center h-10 w-10 mx-auto' : 'gap-3 px-3 py-2.5',
            isSettingsPath(pathname)
              ? 'bg-sidebar-active text-foreground'
              : 'text-muted-foreground hover:bg-sidebar-hover hover:text-foreground',
          )}
        >
          <Settings className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
          {!collapsed && <span className="truncate">{t('nav.settings')}</span>}
        </NavLink>
      </div>
    </aside>
  );
}
