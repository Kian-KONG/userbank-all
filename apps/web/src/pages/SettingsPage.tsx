import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import {
  CenteredPage,
  PageHeader,
  PageSection,
  SurfaceList,
  SurfaceListRow,
} from '@/components/PageChrome';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useCanResetOrgPasswords } from '@/features/auth/hooks/useOrgFeatures';
import { SettingsChatModelSection } from '@/features/settings/components/SettingsChatModelSection';
import { SettingsFeedbackSection } from '@/features/settings/components/SettingsFeedbackSection';
import { SettingsLogoutSection } from '@/features/settings/components/SettingsLogoutSection';
import { SettingsOrgMembersSection } from '@/features/settings/components/SettingsOrgMembersSection';
import { useAppSelector } from '@/app/hooks';
import { selectColorMode } from '@/features/theme/model/theme-selectors';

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
  const colorMode = useAppSelector(selectColorMode);
  const canResetOrgPasswords = useCanResetOrgPasswords();

  return (
    <CenteredPage>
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

      {canResetOrgPasswords && (
        <PageSection title={t('settings.sections.members')} className="mb-8" compact>
          <SettingsOrgMembersSection />
        </PageSection>
      )}

      <PageSection title={t('settings.sections.account')} className="mb-8" compact>
        <SurfaceList>
          <SettingsLogoutSection />
        </SurfaceList>
      </PageSection>

      <PageSection title={t('settings.sections.advanced')} compact>
        <SurfaceList>
          <SettingsChatModelSection />
        </SurfaceList>
      </PageSection>
    </CenteredPage>
  );
}
