import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation } from 'react-router-dom';
import { Bot, Database, Package, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { useAuthStore } from '../stores/auth';
import { ROUTES } from '@/constants';

export function Sidebar() {
  const { t } = useTranslation();
  const location = useLocation();
  const [lastPersonaRoute, setLastPersonaRoute] = useState<string>(ROUTES.PERSONA);
  const user = useAuthStore(s => s.user);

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
    <aside className="border-r border-border bg-background shrink-0 flex flex-col w-64">
      <div className="border-b border-border flex items-center justify-between p-3">
        <h1 className="text-lg font-bold tracking-tight">{t('app.title')}</h1>
      </div>

      <nav className="flex-1 space-y-0.5">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={label}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 py-3 px-3 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-primary',
              )
            }
          >
            <Icon className="h-5 w-5 shrink-0" />
            {label}
          </NavLink>
        ))}
        {user?.role === 'admin' && (
          <NavLink
            to="/admin"
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 py-3 px-3 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-primary',
              )
            }
          >
            <Settings className="h-5 w-5 shrink-0" />
            Admin
          </NavLink>
        )}
      </nav>

      <div className="border-t border-border p-3 space-y-2">
        <div className="flex items-center justify-between">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
        <p className="text-[11px] text-muted-foreground">{t('app.version')}</p>
      </div>
    </aside>
  );
}
