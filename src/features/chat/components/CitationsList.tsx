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

export function CitationsList({ citations, evidence, onOpen }: Props) {
  const { t } = useTranslation();
  const { knowledge } = splitChatCitations(citations);
  const showSourcesRow = knowledge.length > 0 || Boolean(evidence);

  if (!showSourcesRow) return null;

  const groups = groupCitations(knowledge);

  return (
    <footer className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
      {groups.length > 0 ? (
        <>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-border hover:bg-background hover:text-foreground"
            onClick={() => onOpen()}
            title={t('chat.sourcesPanel.hint')}
          >
            <BookOpen className="h-3 w-3 shrink-0" />
            {t('chat.sources')}
            <span className="rounded-full bg-muted px-1.5 text-[10px] font-medium tabular-nums text-foreground/70">
              {groups.length}
            </span>
            <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />
          </button>
          {groups.slice(0, 3).map((group, index) => (
            <button
              key={group.key}
              type="button"
              className="inline-flex max-w-[10rem] items-center gap-1 rounded-full bg-muted/70 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              onClick={() => onOpen(group.items[0])}
              title={group.title}
            >
              <span className="shrink-0 text-[10px] font-semibold tabular-nums opacity-70">
                {index + 1}
              </span>
              <span className="truncate">{group.title}</span>
            </button>
          ))}
          {groups.length > 3 && (
            <button
              type="button"
              className="inline-flex items-center rounded-full bg-muted/70 px-2 py-1 text-[11px] tabular-nums text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              onClick={() => onOpen()}
            >
              +{groups.length - 3}
            </button>
          )}
        </>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
          <BookOpen className="h-3 w-3 shrink-0" />
          {t('chat.sources')}
        </span>
      )}
      {evidence ? (
        <span
          className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-muted-foreground"
          title={t(`chat.evidence.${evidence}`)}
        >
          <span className={cn('h-1.5 w-1.5 rounded-full', EVIDENCE_DOT[evidence])} />
          {t(`chat.evidence.${evidence}`)}
        </span>
      ) : null}
    </footer>
  );
}
