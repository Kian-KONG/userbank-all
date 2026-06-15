import { ChevronRight, LogOut, Star, Users, UserCog, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SettingsFeedbackSection } from '@/features/settings/components/SettingsFeedbackSection';
import { ROUTES } from '@/constants';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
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

function SettingsLinkRow({
  to,
  icon: Icon,
  title,
  description,
}: {
  to: string;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent/50"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
        <Icon className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

function SettingsStaticRow({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const logout = useAuthStore((s) => s.logout);
  const colorMode = useThemeStore((s) => s.colorMode);

  const handleLogout = () => {
    logout();
    window.location.assign('/');
  };

  return (
    <main className="mx-auto h-full max-w-[640px] overflow-y-auto px-4 py-6 scrollbar-none">
      <div className="mb-8">
        <h1 className="text-[1.25rem] font-bold">{t('settings.pageTitle')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('settings.subtitle')}</p>
      </div>

      <SettingsSection title={t('settings.sections.persona')}>
        <SettingsLinkRow
          to={ROUTES.PERSONA}
          icon={Star}
          title={t('settings.personaHome')}
          description={t('settings.personaHomeDesc')}
        />
        <SettingsLinkRow
          to={ROUTES.PERSONA_POOL}
          icon={Users}
          title={t('settings.personaLibrary')}
          description={t('settings.personaLibraryDesc')}
        />
        <SettingsLinkRow
          to={ROUTES.PERSONA_MANAGEMENT}
          icon={UserCog}
          title={t('settings.personaManagement')}
          description={t('settings.personaManagementDesc')}
        />
      </SettingsSection>

      <SettingsSection title={t('settings.sections.preferences')}>
        <SettingsStaticRow
          title={t('settings.language')}
          action={<LanguageSwitcher className="min-w-[120px]" />}
        />
        <SettingsStaticRow
          title={t('settings.theme')}
          description={colorMode === 'dark' ? t('settings.themeDark') : t('settings.themeLight')}
          action={<ThemeToggle />}
        />
      </SettingsSection>

      <SettingsSection title={t('settings.sections.support')}>
        <SettingsFeedbackSection />
      </SettingsSection>

      <SettingsSection title={t('settings.sections.account')}>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-icon">
            <LogOut className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground">{t('settings.logout')}</p>
            <p className="text-xs text-muted-foreground">{t('settings.logoutDesc')}</p>
          </div>
        </button>
      </SettingsSection>
    </main>
  );
}
