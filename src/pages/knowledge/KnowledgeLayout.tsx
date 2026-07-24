import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { FileText, FileStack, History } from 'lucide-react';
import { ROUTES } from '@/constants';
import { cn } from '@/lib/utils';
import { useCanManageOrgKnowledge, useCanUploadFiles } from '@/features/auth/hooks/useOrgFeatures';

function tabClassName(isActive: boolean): string {
  return cn(
    'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
    isActive
      ? 'border-primary text-primary'
      : 'border-transparent text-muted-foreground hover:text-foreground',
  );
}

export function KnowledgeLayout() {
  const { t } = useTranslation();
  const canManageOrgKnowledge = useCanManageOrgKnowledge();
  const canUploadFiles = useCanUploadFiles();

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
      <div className="mb-6">
        <h1 className="text-[1.25rem] font-bold">{t('knowledge.pageTitle')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('knowledge.layoutSubtitle')}
        </p>
      </div>

      {!canUploadFiles && (
        <div
          role="status"
          className="mb-6 rounded-[10px] border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
        >
          {t('knowledge.temporarilyDisabledBanner')}
        </div>
      )}

      <div className="mb-6 flex gap-1 border-b border-border">
        <NavLink
          to={ROUTES.KNOWLEDGE_TEXT}
          className={({ isActive }) => tabClassName(isActive)}
        >
          <FileText className="h-4 w-4 inline mr-1.5" />
          {t('knowledge.textEntryTab')}
        </NavLink>
        <NavLink
          to={ROUTES.KNOWLEDGE_IMAGE}
          className={({ isActive }) => tabClassName(isActive)}
        >
          <FileStack className="h-4 w-4 inline mr-1.5" />
          {t('knowledge.documentEntryTab')}
        </NavLink>
        {canManageOrgKnowledge && (
          <NavLink
            to={ROUTES.KNOWLEDGE_ACTIVITY}
            className={({ isActive }) => tabClassName(isActive)}
          >
            <History className="h-4 w-4 inline mr-1.5" />
            {t('knowledge.activityTab')}
          </NavLink>
        )}
      </div>

      <Outlet />
    </main>
  );
}
