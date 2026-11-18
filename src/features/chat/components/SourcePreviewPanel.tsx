import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, FileText, X } from 'lucide-react';
import type { Citation } from '@/types/chat';
import { cn } from '@/lib/utils';
import { safeHttpUrl } from '@/lib/safe-url';

export function sourceGroupKey(citation: Citation): string {
  return citation.url ? `${citation.title}::${citation.url}` : citation.title;
}

export function groupCitations(citations: Citation[]): Array<{
  key: string;
  title: string;
  url?: string;
  items: Citation[];
}> {
  const groups: Array<{ key: string; title: string; url?: string; items: Citation[] }> = [];
  for (const citation of citations) {
    const key = sourceGroupKey(citation);
    const existing = groups.find((group) => group.key === key);
    if (existing) {
      existing.items.push(citation);
    } else {
      groups.push({
        key,
        title: citation.title,
        url: citation.url,
        items: [citation],
      });
    }
  }
  return groups;
}

interface Props {
  citations: Citation[];
  activeKey: string;
  onSelect: (key: string) => void;
  onClose: () => void;
}

export function SourcePreviewPanel({ citations, activeKey, onSelect, onClose }: Props) {
  const { t } = useTranslation();
  const groups = groupCitations(citations);
  const active = groups.find((group) => group.key === activeKey) ?? groups[0];
  const activeHref = safeHttpUrl(active?.url);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!active) return null;

  return (
    <>
      <button
        type="button"
        className="absolute inset-0 z-20 bg-black/20 lg:hidden"
        aria-label={t('common.close')}
        onClick={onClose}
      />
      <aside
        className={cn(
          'absolute inset-y-0 right-0 z-30 flex w-[min(100%,22rem)] flex-col border-l border-border bg-background',
          'lg:relative lg:z-auto lg:w-[22rem] lg:shrink-0',
        )}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3">
          <FileText className="h-4 w-4 text-muted-foreground" />
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{t('chat.sources')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover"
            aria-label={t('common.close')}
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {groups.length > 1 && (
          <nav className="shrink-0 border-b border-border px-2 py-2">
            <ul className="flex flex-col gap-0.5">
              {groups.map((group) => (
                <li key={group.key}>
                  <button
                    type="button"
                    onClick={() => onSelect(group.key)}
                    className={cn(
                      'w-full truncate rounded-md px-2 py-1.5 text-left text-xs',
                      group.key === active.key
                        ? 'bg-muted font-medium text-foreground'
                        : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    )}
                  >
                    {group.title}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <h3 className="text-sm font-semibold leading-snug text-foreground">{active.title}</h3>
          {activeHref ? (
            <a
              href={activeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-xs text-primary no-underline hover:underline"
            >
              {t('chat.openSource')}
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : active.url ? (
            <span className="mt-1 block break-all text-xs text-muted-foreground">{active.url}</span>
          ) : null}
          <div className="mt-3 flex flex-col gap-3">
            {active.items.map((item, i) => {
              const score =
                typeof item.score === 'number' && Number.isFinite(item.score)
                  ? item.score.toFixed(2)
                  : null;
              return (
                <div key={item.id || `${active.key}-${i}`}>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                    {item.snippet || t('chat.sourceEmpty')}
                  </p>
                  {score && (
                    <p className="mt-1 text-xs tabular-nums text-muted-foreground/80">
                      {t('chat.sourceScore', { score })}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </>
  );
}
