import { Building2, Bot, ChevronRight, LogOut, Mail, User, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { APP_USER_AVATAR_SRC, ROUTES } from '@/constants';
import { useCanAccessChatModelLab, useOrgFeatures } from '@/features/auth/hooks/useOrgFeatures';
import { ChangePasswordSection } from '@/features/user/components/ChangePasswordSection';
import { useAuthStore } from '@/stores/auth';

function UserSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      <div className="overflow-hidden rounded-[10px] bg-background divide-y divide-border">
        {children}
      </div>
    </section>
  );
}

function InfoRow({
  icon: Icon,
  title,
  value,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
        <Icon className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{value}</p>
      </div>
    </div>
  );
}

export function UserPage() {
  const { t } = useTranslation();
  const logout = useAuthStore((s) => s.logout);
  const profile = useAuthStore((s) => s.profile);
  const storeOrgId = useAuthStore((s) => s.organizationId);
  const { data } = useOrgFeatures();
  const orgId = data?.orgId ?? storeOrgId ?? null;
  const canAccessChatModelLab = useCanAccessChatModelLab();

  const displayName =
    profile?.name ?? profile?.username ?? profile?.email ?? t('user.anonymous');
  const avatarSrc = profile?.picture ?? APP_USER_AVATAR_SRC;
  const avatarFallback = (profile?.name ?? profile?.username ?? profile?.email ?? 'UB')
    .slice(0, 2)
    .toUpperCase();

  return (
    <main className="mx-auto h-full max-w-[640px] overflow-y-auto px-4 py-6 scrollbar-none">
      <div className="mb-8 flex items-center gap-4">
        <Avatar className="h-16 w-16 border-2 border-white shadow-sm">
          <AvatarImage src={avatarSrc} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-primary text-sm font-semibold">
            {avatarFallback}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h1 className="truncate text-[1.25rem] font-bold">{displayName}</h1>
          <p className="mt-1 truncate text-sm text-muted-foreground">
            {profile?.email ?? t('user.subtitle')}
          </p>
        </div>
      </div>

      <UserSection title={t('user.sections.profile')}>
        {profile?.username && (
          <InfoRow icon={User} title={t('user.username')} value={profile.username} />
        )}
        <InfoRow
          icon={Mail}
          title={t('user.email')}
          value={profile?.email ?? t('user.unavailable')}
        />
      </UserSection>

      <UserSection title={t('user.sections.organization')}>
        <InfoRow
          icon={Building2}
          title={t('user.currentOrg')}
          value={data?.orgName?.trim() || orgId || t('user.unavailable')}
        />
      </UserSection>

      {canAccessChatModelLab && (
        <UserSection title={t('user.sections.tools')}>
          <Link
            to={ROUTES.CHAT_MODEL_LAB}
            className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
              <Bot className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">{t('chatModelLab.title')}</p>
              <p className="text-xs text-muted-foreground">{t('chatModelLab.linkDesc')}</p>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        </UserSection>
      )}

      <UserSection title={t('user.sections.account')}>
        <ChangePasswordSection />
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
            <LogOut className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">{t('user.logout')}</p>
            <p className="text-xs text-muted-foreground">{t('user.logoutDesc')}</p>
          </div>
        </button>
      </UserSection>
    </main>
  );
}
