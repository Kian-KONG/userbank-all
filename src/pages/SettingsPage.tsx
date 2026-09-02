import { LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import {
  PageHeader,
  PageScrollArea,
  PageSection,
  SurfaceList,
  SurfaceListRow,
} from '@/components/PageChrome';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useCanResetOrgPasswords } from '@/features/auth/hooks/useOrgFeatures';
import { SettingsChangePasswordSection } from '@/features/settings/components/SettingsChangePasswordSection';
import { SettingsFeedbackSection } from '@/features/settings/components/SettingsFeedbackSection';
import { SettingsOrgMembersSection } from '@/features/settings/components/SettingsOrgMembersSection';
import { useAuthStore } from '@/stores/auth';
import { useThemeStore } from '@/stores/theme';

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
    <SurfaceListRow>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="shrink-0">{action}</div>
    </SurfaceListRow>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const logout = useAuthStore((s) => s.logout);
  const colorMode = useThemeStore((s) => s.colorMode);
  const canResetOrgPasswords = useCanResetOrgPasswords();

  const handleLogout = () => {
    logout();
    window.location.assign('/');
  };

  return (
    <PageScrollArea className="h-full py-6">
      <PageHeader
        title={t('settings.pageTitle')}
        subtitle={t('settings.subtitle')}
      />

      <PageSection title={t('settings.sections.preferences')} className="mb-8" compact>
        <SurfaceList>
          <SettingsStaticRow
            title={t('settings.language')}
            action={<LanguageSwitcher className="min-w-[120px]" />}
          />
          <SettingsStaticRow
            title={t('settings.theme')}
            description={colorMode === 'dark' ? t('settings.themeDark') : t('settings.themeLight')}
            action={<ThemeToggle />}
          />
        </SurfaceList>
      </PageSection>

      <PageSection title={t('settings.sections.support')} className="mb-8" compact>
        <SurfaceList>
          <SettingsFeedbackSection />
        </SurfaceList>
      </PageSection>

      <PageSection title={t('settings.sections.account')} className="mb-8" compact>
        <SurfaceList>
          <SettingsChangePasswordSection />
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
        </SurfaceList>
      </PageSection>

      {canResetOrgPasswords && (
        <PageSection title={t('settings.sections.members')} className="mb-8" compact>
          <SettingsOrgMembersSection />
        </PageSection>
      )}
    </PageScrollArea>
  );
}
