import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router-dom';
import { Bot, Database, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { ROUTES } from '@/constants';

interface Props {
  collapsed: boolean;
  onToggle: () => void;
}

export function Sidebar({ collapsed, onToggle }: Props) {
  const { t } = useTranslation();
  const location = useLocation();
  const lastPersonaRoute = useRef<string>(ROUTES.PERSONA);

  useEffect(() => {
    if (location.pathname === '/persona' || location.pathname.startsWith('/persona/chat')) {
      lastPersonaRoute.current = location.pathname + location.search;
    }
  }, [location.pathname, location.search]);

  const navItems = [
    { to: lastPersonaRoute.current, label: t('nav.persona'), icon: Bot },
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

      <nav className="flex-1 px-2 py-3 space-y-0.5">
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
            key={label}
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
