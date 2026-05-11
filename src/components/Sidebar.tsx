import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { MessageSquare, Bot, Package, Database } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';
import { ROUTES } from '@/constants';

export function Sidebar() {
  const { t } = useTranslation();

  const navItems = [
    { to: ROUTES.CHAT, label: t('nav.chat'), icon: MessageSquare },
    { to: ROUTES.PERSONA, label: t('nav.persona'), icon: Bot },
    { to: ROUTES.PRODUCT, label: t('nav.product'), icon: Package },
    { to: ROUTES.KNOWLEDGE, label: t('nav.knowledge'), icon: Database },
  ];

  return (
    <aside className="w-56 border-r border-border bg-card shrink-0 flex flex-col">
      <div className="px-4 py-5 border-b border-border">
        <h1 className="text-sm font-bold tracking-tight">{t('app.title')}</h1>
      </div>
      <nav className="flex-1 px-2 py-3 space-y-0.5">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="px-4 py-3 border-t border-border space-y-2">
        <div className="flex items-center justify-between">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
        <p className="text-[11px] text-muted-foreground">{t('app.version')}</p>
      </div>
    </aside>
  );
}
