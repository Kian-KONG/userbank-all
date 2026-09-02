import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Citation } from '@/types/chat';
import { CitationIndexMark } from './CitationIndexMark';
import { cn } from '@/lib/utils';

interface Props {
  citations: Citation[];
  open: boolean;
  activeIndex: number | null;
  onOpenChange: (open: boolean) => void;
  onSelect: (index: number) => void;
}

export function CitationsList({
  citations,
  open,
  activeIndex,
  onOpenChange,
  onSelect,
}: Props) {
  const { t } = useTranslation();
  const itemRefs = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    if (!open || activeIndex == null) return;
    itemRefs.current[activeIndex - 1]?.scrollIntoView({
      block: 'nearest',
      behavior: 'smooth',
    });
  }, [open, activeIndex]);

  if (citations.length === 0) return null;

  return (
    <footer className="mt-2.5 border-t border-border pt-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className="text-xs font-semibold text-muted-foreground hover:text-foreground"
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
        >
          {t('chat.sources')}
        </button>
        {citations.map((citation, i) => {
          const n = i + 1;
          return (
            <CitationIndexMark
              key={citation.id || n}
              index={n}
              label={t('chat.citeSource', { n, title: citation.title })}
              active={activeIndex === n}
              onClick={() => onSelect(n)}
            />
          );
        })}
      </div>
      {open && (
        <ol className="mt-2 flex list-none flex-col gap-1.5">
          {citations.map((citation, i) => {
            const n = i + 1;
            return (
              <li
                key={citation.id || n}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                className={cn(
                  'rounded-md px-1.5 py-1',
                  activeIndex === n && 'bg-muted/70',
                )}
              >
                <div className="flex items-start gap-1.5">
                  <span className="mt-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                    {n}
                  </span>
                  <div className="min-w-0">
                    {citation.url ? (
                      <a
                        href={citation.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-primary no-underline hover:underline"
                      >
                        {citation.title}
                        {citation.chunkIndex != null && (
                          <span className="text-muted-foreground"> · #{citation.chunkIndex}</span>
                        )}
                      </a>
                    ) : (
                      <span className="text-sm text-foreground">
                        {citation.title}
                        {citation.chunkIndex != null && (
                          <span className="text-muted-foreground"> · #{citation.chunkIndex}</span>
                        )}
                      </span>
                    )}
                    {citation.snippet && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {citation.snippet}
                      </p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </footer>
  );
}
