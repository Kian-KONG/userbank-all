import { useTranslation } from 'react-i18next';
import { KnowledgeContainer } from '../features/knowledge/components/KnowledgeContainer';

export function KnowledgePage() {
  const { t } = useTranslation();

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
      <h1 className="mb-6 text-[1.25rem] font-bold">
        {t('knowledge.pageTitle')}
      </h1>
      <KnowledgeContainer />
    </main>
  );
}
