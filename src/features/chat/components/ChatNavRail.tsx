import { useTranslation } from 'react-i18next';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Bot,
  BookOpen,
  Lightbulb,
  MessageSquare,
  Settings,
  Star,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/constants';

export function ChatNavRail() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const topItems = [
    { icon: Bot, label: t('chat.nav.team'), onClick: () => navigate(ROUTES.PERSONA) },
    { icon: Star, label: t('chat.nav.favorites'), onClick: () => {} },
    { icon: MessageSquare, label: t('chat.nav.chat'), active: true, onClick: () => {} },
    { icon: Lightbulb, label: t('chat.nav.ideas'), onClick: () => {} },
    { icon: Users, label: t('chat.nav.groups'), onClick: () => navigate(ROUTES.PERSONA) },
    { icon: BookOpen, label: t('chat.nav.library'), onClick: () => navigate(ROUTES.KNOWLEDGE) },
  ];

  return (
    <nav
      aria-label={t('chat.nav.label')}
      className="hidden md:flex w-14 shrink-0 flex-col items-center border-r border-border bg-sidebar py-3"
    >
      <div className="mb-4 h-9 w-9 rounded-full bg-primary/15 flex items-center justify-center">
        <Bot className="h-5 w-5 text-primary" />
      </div>

      <div className="flex flex-1 flex-col items-center gap-1">
        {topItems.map(({ icon: Icon, label, active, onClick }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            title={label}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'h-10 w-10 inline-flex items-center justify-center rounded-md transition-colors',
              active
                ? 'bg-sidebar-active text-primary'
                : 'text-muted-foreground hover:bg-sidebar-hover hover:text-foreground',
            )}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        ))}
      </div>

      <NavLink
        to={ROUTES.PERSONA}
        title={t('chat.nav.settings')}
        aria-label={t('chat.nav.settings')}
        className="mt-auto h-10 w-10 inline-flex items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover hover:text-foreground transition-colors"
      >
        <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </NavLink>
    </nav>
  );
}
