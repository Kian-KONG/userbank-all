import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorMessage } from '@/components/ErrorMessage';
import { KnowledgeDocumentList } from '@/features/knowledge/components/KnowledgeDocumentList';
import { useVisibleKnowledgeDocuments } from '@/features/knowledge/hooks/useKnowledgeDocuments';
import { getErrorMessage } from '@/lib/errors';
import {
  compareKnowledgeFilename,
  knowledgeFileGroup,
  KNOWLEDGE_FILE_GROUP_ORDER,
} from '@/lib/knowledge-file-type';
import { PageSection } from '@/components/PageChrome';
import { cn } from '@/lib/utils';
import type { KnowledgeDocument } from '@/types/knowledge';

export type KnowledgeLibrarySort = 'type' | 'name' | 'date';

const SORT_OPTIONS: KnowledgeLibrarySort[] = ['type', 'name', 'date'];

const SORT_LABEL_KEY: Record<KnowledgeLibrarySort, string> = {
  type: 'knowledge.sortByType',
  name: 'knowledge.sortByName',
  date: 'knowledge.sortByDate',
};

function sortDocuments(
  documents: KnowledgeDocument[],
  sortBy: KnowledgeLibrarySort,
): KnowledgeDocument[] {
  const copy = [...documents];
  if (sortBy === 'name') {
    copy.sort((a, b) => compareKnowledgeFilename(a.filename, b.filename));
    return copy;
  }
  if (sortBy === 'date') {
    copy.sort((a, b) => {
      const aTs = Date.parse(a.createdAt) || 0;
      const bTs = Date.parse(b.createdAt) || 0;
      return bTs - aTs;
    });
    return copy;
  }
  copy.sort((a, b) => {
    const groupDelta =
      KNOWLEDGE_FILE_GROUP_ORDER.indexOf(knowledgeFileGroup(a.filename))
      - KNOWLEDGE_FILE_GROUP_ORDER.indexOf(knowledgeFileGroup(b.filename));
    if (groupDelta !== 0) return groupDelta;
    return compareKnowledgeFilename(a.filename, b.filename);
  });
  return copy;
}

export function KnowledgeLibraryPage() {
  const { t } = useTranslation();
  const [sortBy, setSortBy] = useState<KnowledgeLibrarySort>('type');
  const docsQuery = useVisibleKnowledgeDocuments();
  const documents = useMemo(
    () => sortDocuments(docsQuery.data ?? [], sortBy),
    [docsQuery.data, sortBy],
  );

  const listError = docsQuery.error
    ? getErrorMessage(docsQuery.error, t('knowledge.loadError'))
    : null;

  return (
    <>
      <PageSection
        title={
          documents.length > 0
            ? `${t('knowledge.listTitle')} · ${t('knowledge.listCount', { count: documents.length })}`
            : t('knowledge.listTitle')
        }
        actions={(
          <div
            className="flex items-center gap-1"
            role="tablist"
            aria-label={t('knowledge.sortLabel')}
          >
            {SORT_OPTIONS.map((option) => {
              const selected = sortBy === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSortBy(option)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    selected
                      ? 'bg-accent text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t(SORT_LABEL_KEY[option])}
                </button>
              );
            })}
          </div>
        )}
      >
        {listError && (
          <div className="mb-4">
            <ErrorMessage message={listError} />
          </div>
        )}

        <KnowledgeDocumentList
          documents={documents}
          isLoading={docsQuery.isPending}
          emptyTitle={t('knowledge.emptyLibrary')}
          groupByType={sortBy === 'type'}
        />
      </PageSection>
    </>
  );
}
