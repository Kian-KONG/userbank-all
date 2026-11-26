import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { PageSection, SurfaceList, SurfaceListRow, SurfacePanel } from '@/components/PageChrome';
import { Skeleton } from '@/components/ui/skeleton';
import {
  knowledgeFileGroup,
  knowledgeFileGroupLabelKey,
  knowledgeFileKind,
  knowledgeFileKindLabelKey,
  KNOWLEDGE_FILE_GROUP_ORDER,
  type KnowledgeFileGroup,
} from '@/lib/knowledge-file-type';
import type { KnowledgeDocument } from '@/types/knowledge';
import {
  FileSpreadsheet,
  FileText,
  Presentation,
  type LucideIcon,
} from 'lucide-react';

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatAddedOn(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

const GROUP_ICONS: Record<KnowledgeFileGroup, LucideIcon> = {
  presentation: Presentation,
  spreadsheet: FileSpreadsheet,
  document: FileText,
  pdf: FileText,
  text: FileText,
  other: FileText,
};

interface KnowledgeDocumentListProps {
  documents: KnowledgeDocument[];
  isLoading: boolean;
  emptyTitle: string;
  groupByType?: boolean;
}

export function KnowledgeDocumentList({
  documents,
  isLoading,
  emptyTitle,
  groupByType = false,
}: KnowledgeDocumentListProps) {
  const { t } = useTranslation();

  const grouped = useMemo(() => {
    if (!groupByType) {
      return [{ group: null as KnowledgeFileGroup | null, docs: documents }];
    }
    const buckets = new Map<KnowledgeFileGroup, KnowledgeDocument[]>();
    for (const doc of documents) {
      const group = knowledgeFileGroup(doc.filename);
      const list = buckets.get(group);
      if (list) list.push(doc);
      else buckets.set(group, [doc]);
    }
    return KNOWLEDGE_FILE_GROUP_ORDER
      .filter((group) => (buckets.get(group)?.length ?? 0) > 0)
      .map((group) => ({ group, docs: buckets.get(group) ?? [] }));
  }, [documents, groupByType]);

  if (isLoading && documents.length === 0) {
    return (
      <SurfaceList>
        {[1, 2, 3, 4].map((i) => (
          <SurfaceListRow key={i}>
            <Skeleton className="h-9 w-9 shrink-0 rounded-md" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-3 w-28" />
            </div>
          </SurfaceListRow>
        ))}
      </SurfaceList>
    );
  }

  if (documents.length === 0) {
    return (
      <SurfacePanel className="px-4 py-16 text-center">
        <p className="text-muted-foreground text-sm font-medium">{emptyTitle}</p>
      </SurfacePanel>
    );
  }

  return (
    <div className="space-y-6">
      {grouped.map(({ group, docs }) => (
        <PageSection
          key={group ?? 'all'}
          title={group ? `${t(knowledgeFileGroupLabelKey(group))} (${docs.length})` : undefined}
          compact
        >
          <SurfaceList>
            {docs.map((doc) => (
              <DocumentRow key={doc.id} document={doc} />
            ))}
          </SurfaceList>
        </PageSection>
      ))}
    </div>
  );
}

function DocumentRow({ document: doc }: { document: KnowledgeDocument }) {
  const { t } = useTranslation();
  const kind = knowledgeFileKind(doc.filename);
  const group = knowledgeFileGroup(doc.filename);
  const Icon = GROUP_ICONS[group];
  const addedOn = formatAddedOn(doc.createdAt);
  const meta = [
    t(knowledgeFileKindLabelKey(kind)),
    formatSize(doc.size),
    addedOn,
  ].filter(Boolean);

  return (
    <div className="flex w-full items-center gap-3 px-4 py-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-sidebar-icon">
        <Icon className="h-[18px] w-[18px] text-foreground" strokeWidth={1.75} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{doc.filename}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {meta.join(' · ')}
        </p>
      </div>
    </div>
  );
}
