import { Bell } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { APP_USER_AVATAR_SRC, ROUTES } from '@/constants';
import { PAGE_INSET_CLASS, PageTitle } from '@/components/PageChrome';
import { cn } from '@/lib/utils';
import { LandingQuickActions } from '@/features/persona/components/LandingQuickActions';
import { useOrgFeatures } from '@/features/auth/hooks/useOrgFeatures';
import { useAuthStore } from '@/stores/auth';
import type { Persona } from '@/types/persona';

interface Props {
  personas?: Persona[];
}

export function AppTopBar({ personas = [] }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const profile = useAuthStore((s) => s.profile);
  const { data } = useOrgFeatures();
  const orgName = data?.orgName?.trim() || null;
  const workspaceTitle = orgName
    ? t('app.workspace', { org: orgName })
    : t('app.workspaceBare');
  const avatarSrc = profile?.picture ?? APP_USER_AVATAR_SRC;
  const avatarFallback = (profile?.name ?? profile?.username ?? profile?.email ?? 'UB')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className={cn('sticky top-0 z-10 shrink-0 py-4 lg:pr-10', PAGE_INSET_CLASS)}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col items-start gap-3">
          <PageTitle>
            {workspaceTitle}
          </PageTitle>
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
          <button
            type="button"
            onClick={() => navigate(ROUTES.USER)}
            className="rounded-full transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            aria-label={t('user.openProfile')}
          >
            <Avatar className="h-9 w-9 border-2 border-white shadow-sm">
              <AvatarImage src={avatarSrc} alt={t('user.openProfile')} />
              <AvatarFallback className="bg-primary/20 text-primary text-xs font-semibold">
                {avatarFallback}
              </AvatarFallback>
            </Avatar>
          </button>
        </div>
      </div>
    </header>
  );
}
