import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpen, ExternalLink, Globe, Quote, X } from 'lucide-react';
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
  grounded: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  low_evidence: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  abstain: 'bg-muted text-muted-foreground',
};

function relevancePercent(score: number | undefined): number | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  const normalized = score > 1 ? score / 100 : score;
  return Math.round(Math.min(1, Math.max(0, normalized)) * 100);
}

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
    <div className="flex h-full flex-col bg-sidebar">
      <header className="flex shrink-0 items-center gap-2.5 px-5 pb-3 pt-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-sidebar-icon">
          <BookOpen className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold leading-tight">{t('chat.sources')}</h2>
          <p className="text-[11px] leading-tight text-muted-foreground">
            {t('chat.sourcesPanel.count', { count: groups.length })}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-hover hover:text-foreground"
          aria-label={t('chat.sourcesPanel.backToPersona')}
          title={t('chat.sourcesPanel.backToPersona')}
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {evidence ? (
        <div className="shrink-0 px-5 pb-3">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium',
              EVIDENCE_STYLE[evidence],
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {t(`chat.evidence.${evidence}`)}
          </span>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-none px-4 pb-5">
        {groups.length > 1 && (
          <nav className="mb-3 flex flex-col gap-1" aria-label={t('chat.sources')}>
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
                    'group flex w-full items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-left transition-colors',
                    isActive
                      ? 'border-border bg-background shadow-sm'
                      : 'border-transparent hover:bg-sidebar-hover',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold tabular-nums',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground group-hover:text-foreground',
                    )}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block truncate text-xs leading-snug',
                        isActive ? 'font-semibold text-foreground' : 'font-medium text-foreground/80',
                      )}
                    >
                      {group.title}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                      {web ? <Globe className="h-2.5 w-2.5 shrink-0" /> : <BookOpen className="h-2.5 w-2.5 shrink-0" />}
                      <span className="truncate">{host ?? t('chat.sourcesPanel.knowledge')}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        )}

        <article className="rounded-[12px] border border-border bg-background p-4 shadow-sm">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-muted">
              {activeIsWeb ? (
                <Globe className="h-4 w-4 text-muted-foreground" />
              ) : (
                <BookOpen className="h-4 w-4 text-muted-foreground" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold leading-snug text-foreground">{active.title}</h3>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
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
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground no-underline transition-colors hover:bg-muted"
            >
              {t('chat.openSource')}
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : active.url ? (
            <span className="mt-2 block break-all text-xs text-muted-foreground">{active.url}</span>
          ) : null}

          <div className="mt-4 flex flex-col gap-3">
            {active.items.map((item, i) => {
              const percent = relevancePercent(item.score);
              return (
                <figure
                  key={item.id || `${active.key}-${i}`}
                  className="rounded-[10px] bg-muted/50 p-3"
                >
                  <Quote className="mb-1.5 h-3.5 w-3.5 text-muted-foreground/60" />
                  <blockquote className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/85">
                    {item.snippet || t('chat.sourceEmpty')}
                  </blockquote>
                  {percent != null && (
                    <figcaption className="mt-2.5 flex items-center gap-2">
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-primary/70"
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
        </article>
      </div>
    </div>
  );
}
