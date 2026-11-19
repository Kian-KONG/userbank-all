import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, ExternalLink, Globe, X } from 'lucide-react';
import type { Citation, RagEvidence } from '@/types/chat';
import { cn } from '@/lib/utils';
import { safeHttpUrl } from '@/lib/safe-url';
import { citationHost, groupCitations, isWebCitation } from '../lib/chat-citations';

export { groupCitations, sourceGroupKey } from '../lib/chat-citations';

interface Props {
  citations: Citation[];
  activeKey: string;
  evidence?: RagEvidence;
  onSelect: (key: string) => void;
  onClose: () => void;
}

const EVIDENCE_STYLE: Record<RagEvidence, string> = {
  grounded: 'border-transparent bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
  low_evidence: 'border-transparent bg-amber-500/12 text-amber-700 dark:text-amber-400',
  abstain: 'bg-muted text-muted-foreground',
};

function relevancePercent(score: number | undefined): number | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  const normalized = score > 1 ? score / 100 : score;
  return Math.round(Math.min(1, Math.max(0, normalized)) * 100);
}

/**
 * Sources panel, styled after shadcn's default Cards/Tabs: white surfaces,
 * 6px radii, hairline borders, muted secondary text, subtle hover states.
 */
export function SourcePreviewPanel({ citations, activeKey, evidence, onSelect, onClose }: Props) {
  const { t } = useTranslation();
  const groups = groupCitations(citations);
  const active = groups.find((group) => group.key === activeKey) ?? groups[0];

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!active) return null;

  const activeIsWeb = isWebCitation(active.items[0]);
  const activeHref = safeHttpUrl(active.url);
  const activeHost = citationHost(active.url);

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Header — shadcn PanelHeader: title + muted description + ghost icon button */}
      <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold leading-none tracking-tight">
            <BookOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
            {t('chat.sources')}
          </h2>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t('chat.sourcesPanel.count', { count: groups.length })}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={t('chat.sourcesPanel.backToPersona')}
          title={t('chat.sourcesPanel.backToPersona')}
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {evidence ? (
        <div className="shrink-0 border-b px-4 py-2.5">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium',
              EVIDENCE_STYLE[evidence],
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {t(`chat.evidence.${evidence}`)}
          </span>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-none">
        {groups.length > 1 && (
          <nav className="flex flex-col gap-0.5 border-b p-2" aria-label={t('chat.sources')}>
            {groups.map((group, index) => {
              const isActive = group.key === active.key;
              const web = isWebCitation(group.items[0]);
              const host = citationHost(group.url);
              return (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => onSelect(group.key)}
                  className={cn(
                    'group flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/60',
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-[10px] font-semibold tabular-nums',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block truncate text-xs leading-snug',
                        isActive ? 'font-medium text-accent-foreground' : 'font-normal text-foreground',
                      )}
                    >
                      {group.title}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                      {web ? <Globe className="h-3 w-3 shrink-0" /> : <BookOpen className="h-3 w-3 shrink-0" />}
                      <span className="truncate">{host ?? t('chat.sourcesPanel.knowledge')}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        )}

        <div className="p-3">
          {/* Active source — shadcn Card */}
          <div className="rounded-md border bg-card text-card-foreground shadow-sm">
            <div className="flex flex-col space-y-1.5 p-4">
              <div className="flex items-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
                  {activeIsWeb ? (
                    <Globe className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <BookOpen className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold leading-tight tracking-tight text-foreground">
                    {active.title}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {activeHost ?? t('chat.sourcesPanel.knowledge')}
                    {active.items.length > 1 && (
                      <span className="tabular-nums"> · {t('chat.sourcesPanel.excerpts', { count: active.items.length })}</span>
                    )}
                  </p>
                </div>
              </div>

              {activeHref ? (
                <a
                  href={activeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex h-7 w-fit items-center gap-1.5 rounded-md border bg-background px-2.5 text-xs font-medium text-foreground no-underline shadow-sm transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {t('chat.openSource')}
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : active.url ? (
                <span className="mt-1 block break-all text-xs text-muted-foreground">{active.url}</span>
              ) : null}
            </div>

            <div className="flex flex-col gap-2 border-t p-4 pt-3">
              {active.items.map((item, i) => {
                const percent = relevancePercent(item.score);
                return (
                  <figure
                    key={item.id || `${active.key}-${i}`}
                    className="rounded-md border bg-muted/40 p-3"
                  >
                    <blockquote className="whitespace-pre-wrap text-xs leading-relaxed text-foreground/90">
                      {item.snippet || t('chat.sourceEmpty')}
                    </blockquote>
                    {percent != null && (
                      <figcaption className="mt-2.5 flex items-center gap-2">
                        <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full bg-primary/80"
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                        <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                          {t('chat.sourceScore', { score: (item.score ?? 0).toFixed(2) })}
                        </span>
                      </figcaption>
                    )}
                  </figure>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}