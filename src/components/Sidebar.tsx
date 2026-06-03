import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router-dom';
import { Bot, Database, Package, LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { useAuthStore } from '../stores/auth';
import { ROUTES } from '@/constants';

export function Sidebar() {
  const { t } = useTranslation();
  const location = useLocation();
  const [lastPersonaRoute, setLastPersonaRoute] = useState<string>(ROUTES.PERSONA);


  useEffect(() => {
    if (location.pathname === '/persona' || location.pathname.startsWith('/persona/chat')) {
      setLastPersonaRoute(location.pathname + location.search);
    }
  }, [location.pathname, location.search]);

  const navItems = [
    { to: lastPersonaRoute, label: t('nav.persona'), icon: Bot },
    { to: ROUTES.PRODUCT, label: t('nav.product'), icon: Package },
    { to: ROUTES.KNOWLEDGE, label: t('nav.knowledge'), icon: Database },
  ];

  return (
    <aside className="border-r border-border bg-sidebar shrink-0 flex flex-col w-64">
      <div className="border-b border-border flex items-center justify-between p-3">
        <h1 className="text-lg font-semibold tracking-tight">{t('app.title')}</h1>
      </div>

      <nav className="flex-1 space-y-0.5 p-2">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={label}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 py-2.5 px-3 text-sm font-medium rounded-md transition-colors',
                isActive
                  ? 'bg-sidebar-active text-foreground'
                  : 'text-muted-foreground hover:bg-sidebar-hover hover:text-foreground',
              )
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-border p-3 space-y-2">
        <div className="flex items-center justify-between">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
        <button
          onClick={() => useAuthStore.getState().logout()}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive w-full"
        >
          <LogOut className="h-3 w-3" /> Sign out
        </button>
        <p className="text-[11px] text-muted-foreground">{t('app.version')}</p>
      </div>
    </aside>
  );
}
