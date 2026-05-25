import { useTranslation } from 'react-i18next';
import { KnowledgeContainer } from '../features/knowledge/components/KnowledgeContainer';

export function KnowledgePage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto max-w-[720px] px-4 py-6 h-full overflow-y-auto">
      <h1 className="mb-6 border-b border-border pb-4 text-xl font-semibold">
        {t('knowledge.pageTitle')}
      </h1>
      <KnowledgeContainer />
    </main>
  );
}
