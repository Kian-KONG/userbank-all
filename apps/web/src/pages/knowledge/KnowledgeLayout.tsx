import { Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PageHeader, PageScrollArea } from '@/components/PageChrome';

export function KnowledgeLayout() {
  const { t } = useTranslation();

  return (
    <PageScrollArea className="h-full py-6">
      <PageHeader
        title={t('knowledge.pageTitle')}
        subtitle={t('knowledge.layoutSubtitle')}
      />
      <Outlet />
    </PageScrollArea>
  );
}
