import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router-dom';
import { Bot, BookOpen, ChevronLeft, ChevronRight, Lightbulb, MessageSquare, Settings, Star, type LucideIcon } from 'lucide-react';
import { AppLogo } from '@/components/AppLogo';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/constants';
import { useCanAccessChatModelLab, useWorkspaceTitle } from '@/features/auth/hooks/useOrgFeatures';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectSidebarCollapsed } from '@/features/sidebar/model/sidebar-selectors';
import { toggleSidebar } from '@/features/sidebar/model/sidebar-slice';

function isHomePath(pathname: string): boolean {
  return pathname === ROUTES.PERSONA
    || pathname === `${ROUTES.PERSONA}/`
    || pathname.startsWith('/persona/management');
}

function isChatPath(pathname: string): boolean {
  return pathname.startsWith('/persona/chat');
}

function isIdeaPath(pathname: string): boolean {
  return pathname.startsWith('/idea');
}

function isKnowledgePath(pathname: string): boolean {
  return pathname.startsWith('/knowledge');
}

function isSettingsPath(pathname: string): boolean {
  return pathname.startsWith('/settings');
}

function isChatModelLabPath(pathname: string): boolean {
  return pathname.startsWith(ROUTES.CHAT_MODEL_LAB);
}

function navItemClassName(collapsed: boolean, isActive: boolean): string {
  return cn(
    'flex items-center rounded-[10px] text-sm text-foreground transition-colors',
    collapsed ? 'justify-center h-12 w-12 mx-auto' : 'h-12 gap-3 px-3',
    isActive ? 'bg-sidebar-nav-active font-bold' : 'font-normal hover:bg-sidebar-nav-hover',
  );
}

export function AppNavSidebar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const dispatch = useAppDispatch();
  const collapsed = useAppSelector(selectSidebarCollapsed);
  const toggle = () => dispatch(toggleSidebar());
  const canAccessChatModelLab = useCanAccessChatModelLab();
  const workspaceTitle = useWorkspaceTitle();

  type NavItem = {
    to: string;
    label: string;
    icon: LucideIcon;
    isActive: boolean;
    dividerAfter: boolean;
  };

  const navItems: NavItem[] = [
    {
      to: ROUTES.PERSONA,
      label: t('nav.home'),
      icon: Star,
      isActive: isHomePath(pathname),
      dividerAfter: false,
    },
    {
      to: ROUTES.PERSONA_CHAT,
      label: t('nav.chats'),
      icon: MessageSquare,
      isActive: isChatPath(pathname),
      dividerAfter: false,
    },
    {
      to: ROUTES.IDEA,
      label: t('nav.ideaTesting'),
      icon: Lightbulb,
      isActive: isIdeaPath(pathname),
      dividerAfter: true,
    },
    {
      to: ROUTES.KNOWLEDGE,
      label: t('nav.knowledgeLibrary'),
      icon: BookOpen,
      isActive: isKnowledgePath(pathname),
      dividerAfter: false,
    },
  ];

  if (canAccessChatModelLab) {
    navItems.push({
      to: ROUTES.CHAT_MODEL_LAB,
      label: t('nav.chatModelLab'),
      icon: Bot,
      isActive: isChatModelLabPath(pathname),
      dividerAfter: false,
    });
  }

  return (
    <aside
      className={cn(
        'shrink-0 flex flex-col bg-sidebar-icon transition-[width] duration-200 ease-in-out',
        collapsed ? 'w-14' : 'w-[189px]',
      )}
    >
      <div
        className={cn(
          'flex items-center shrink-0',
          collapsed ? 'justify-center px-2 py-3' : 'justify-between px-3 py-3',
        )}
      >
        <div className={cn('flex items-center min-w-0 gap-2', collapsed && 'justify-center')}>
          <AppLogo className="h-9 w-9 shrink-0" />
          {!collapsed && (
            <span className="truncate text-sm font-bold text-foreground">{workspaceTitle}</span>
          )}
        </div>
        {!collapsed && (
          <button
            type="button"
            onClick={toggle}
            className="h-7 w-7 inline-flex items-center justify-center rounded-[10px] text-foreground hover:bg-sidebar-nav-hover transition-colors"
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
          className="mx-auto mt-2 h-7 w-7 inline-flex items-center justify-center rounded-[10px] text-foreground hover:bg-sidebar-nav-hover transition-colors"
          aria-label={t('nav.expandSidebar')}
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      )}

      <nav className="flex-1 px-2 py-3 space-y-1 overflow-y-auto scrollbar-none">
        {navItems.map(({ to, label, icon: Icon, isActive, dividerAfter }) => (
          <div key={to}>
            <NavLink
              to={to}
              title={collapsed ? label : undefined}
              className={navItemClassName(collapsed, isActive)}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
              {!collapsed && <span className="truncate">{label}</span>}
            </NavLink>
            {dividerAfter && (
              <div className="mx-1 mt-2 border-t border-border" role="presentation" />
            )}
          </div>
        ))}
      </nav>

      <div className="px-2 pb-3 shrink-0">
        <NavLink
          to={ROUTES.SETTINGS}
          title={collapsed ? t('nav.settings') : undefined}
          className={navItemClassName(collapsed, isSettingsPath(pathname))}
        >
          <Settings className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
          {!collapsed && <span className="truncate">{t('nav.settings')}</span>}
        </NavLink>
      </div>
    </aside>
  );
}
