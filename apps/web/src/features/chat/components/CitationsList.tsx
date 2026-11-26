import { useTranslation } from 'react-i18next';
import { BookOpen, ChevronRight } from 'lucide-react';
import type { Citation, RagEvidence } from '@/types/chat';
import { cn } from '@/lib/utils';
import { groupCitations, splitChatCitations } from '../lib/chat-citations';

interface Props {
  citations: Citation[];
  evidence?: RagEvidence;
  onOpen: (citation?: Citation) => void;
}

export { isWebCitation, splitChatCitations } from '../lib/chat-citations';

const EVIDENCE_DOT: Record<RagEvidence, string> = {
  grounded: 'bg-emerald-500',
  low_evidence: 'bg-amber-500',
  abstain: 'bg-muted-foreground/50',
};

/**
 * Inline citations summary, styled after shadcn's default button/badge
 * treatments: 6px radius, thin border, muted background, subtle hover.
 */
export function CitationsList({ citations, evidence, onOpen }: Props) {
  const { t } = useTranslation();
  const { knowledge } = splitChatCitations(citations);
  const showSourcesRow = knowledge.length > 0 || Boolean(evidence);

  if (!showSourcesRow) return null;

  const groups = groupCitations(knowledge);

  return (
    <footer className="mt-3 flex flex-wrap items-center gap-1.5 border-t pt-3">
      {groups.length > 0 ? (
        <>
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            onClick={() => onOpen()}
            title={t('chat.sourcesPanel.hint')}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            {t('chat.sources')}
            <span className="rounded-sm bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
              {groups.length}
            </span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          </button>
          {groups.slice(0, 3).map((group, index) => (
            <button
              key={group.key}
              type="button"
              className="inline-flex h-7 max-w-[10rem] items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              onClick={() => onOpen(group.items[0])}
              title={group.title}
            >
              <span className="shrink-0 text-[10px] font-semibold tabular-nums text-muted-foreground/70">
                {index + 1}
              </span>
              <span className="truncate">{group.title}</span>
            </button>
          ))}
          {groups.length > 3 && (
            <button
              type="button"
              className="inline-flex h-7 items-center rounded-md px-2 text-xs tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              onClick={() => onOpen()}
            >
              +{groups.length - 3}
            </button>
          )}
        </>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <BookOpen className="h-3.5 w-3.5 shrink-0" />
          {t('chat.sources')}
        </span>
      )}
      {evidence ? (
        <span
          className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground"
          title={t(`chat.evidence.${evidence}`)}
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', EVIDENCE_DOT[evidence])} />
          {t(`chat.evidence.${evidence}`)}
        </span>
      ) : null}
    </footer>
  );
}