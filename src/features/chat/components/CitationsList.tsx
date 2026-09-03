import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import type { Citation } from '@/types/chat';
import { groupCitations } from './SourcePreviewPanel';

interface Props {
  citations: Citation[];
  onOpen: (citation?: Citation) => void;
}

export function CitationsList({ citations, onOpen }: Props) {
  const { t } = useTranslation();

  if (citations.length === 0) return null;

  const docCount = groupCitations(citations).length;

  return (
    <footer className="mt-2.5 border-t border-border pt-2.5">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
        onClick={() => onOpen()}
      >
        <FileText className="h-3.5 w-3.5" />
        {t('chat.sources')}
        {docCount > 1 && (
          <span className="font-normal tabular-nums">· {docCount}</span>
        )}
      </button>
    </footer>
  );
}
