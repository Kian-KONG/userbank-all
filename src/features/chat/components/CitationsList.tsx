import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import type { Citation, RagEvidence } from '@/types/chat';
import { cn } from '@/lib/utils';
import { groupCitations } from './SourcePreviewPanel';
import { WebSearchLabel } from './WebSearchLabel';

interface Props {
  citations: Citation[];
  evidence?: RagEvidence;
  onOpen: (citation?: Citation) => void;
  onOpenWeb?: (citation?: Citation) => void;
}

export function isWebCitation(citation: Citation): boolean {
  return Boolean(citation.url?.trim());
}

export function splitChatCitations(citations: readonly Citation[]): {
  knowledge: Citation[];
  web: Citation[];
} {
  const knowledge: Citation[] = [];
  const web: Citation[] = [];
  for (const citation of citations) {
    if (isWebCitation(citation)) web.push(citation);
    else knowledge.push(citation);
  }
  return { knowledge, web };
}

export function CitationsList({ citations, evidence, onOpen, onOpenWeb }: Props) {
  const { t } = useTranslation();
  const { knowledge, web } = splitChatCitations(citations);
  const showSourcesRow = knowledge.length > 0 || Boolean(evidence);
  const showWebRow = web.length > 0;

  if (!showSourcesRow && !showWebRow) return null;

  const docCount = groupCitations(knowledge).length;
  const webCount = groupCitations(web).length;

  return (
    <footer className="mt-2.5 border-t border-border pt-2.5">
      {showSourcesRow && (
        <div className="flex items-center justify-between gap-3">
          {knowledge.length > 0 ? (
            <button
              type="button"
              className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
              onClick={() => onOpen()}
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              {t('chat.sources')}
              {docCount > 1 && (
                <span className="font-normal tabular-nums">· {docCount}</span>
              )}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              {t('chat.sources')}
            </span>
          )}
          {evidence ? (
            <span className="max-w-[70%] text-right text-xs text-muted-foreground">
              {t(`chat.evidence.${evidence}`)}
            </span>
          ) : null}
        </div>
      )}
      {showWebRow && (
        <button
          type="button"
          className={cn('text-left hover:text-foreground', showSourcesRow && 'mt-1.5')}
          onClick={() => (onOpenWeb ?? onOpen)()}
        >
          <WebSearchLabel status="done" count={webCount} />
        </button>
      )}
    </footer>
  );
}
