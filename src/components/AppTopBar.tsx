import { Bell, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { LandingQuickActions } from '@/features/persona/components/LandingQuickActions';
import type { Persona } from '@/types/persona';

interface Props {
  personas?: Persona[];
}

export function AppTopBar({ personas = [] }: Props) {
  const { t } = useTranslation();

  return (
    <header className="sticky top-0 z-10 shrink-0 pl-8 pr-6 lg:pr-10 py-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col items-start gap-3">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-[20px] font-bold text-foreground hover:opacity-80 transition-opacity"
          >
            {t('app.workspace')}
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          </button>
          <LandingQuickActions personas={personas} />
        </div>

        <div className="flex shrink-0 items-center gap-3 pt-1">
          <button
            type="button"
            className="h-9 w-9 inline-flex items-center justify-center rounded-full text-muted-foreground hover:bg-sidebar-hover transition-colors"
            aria-label={t('app.notifications')}
          >
            <Bell className="h-[18px] w-[18px]" />
          </button>
          <Avatar className="h-9 w-9 border-2 border-white shadow-sm">
            <AvatarFallback className="bg-primary/20 text-primary text-xs font-semibold">
              UB
            </AvatarFallback>
          </Avatar>
        </div>
      </div>
    </header>
  );
}
