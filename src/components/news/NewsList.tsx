import { ExternalLink, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PersonaNews } from '@/types/persona';

interface Props {
  items: PersonaNews[];
  loading?: boolean;
  title?: string;
  emptyText?: string;
  errorText?: string | null;
}

function relativeTime(dateStr: string | null, locale: string): string {
  if (!dateStr) return '';

  const then = new Date(dateStr).getTime();
  if (Number.isNaN(then)) return '';

  const diffSeconds = Math.round((then - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const ranges: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];

  for (const [unit, seconds] of ranges) {
    if (Math.abs(diffSeconds) >= seconds) {
      return formatter.format(Math.round(diffSeconds / seconds), unit);
    }
  }

  return formatter.format(diffSeconds, 'second');
}

function safeExternalUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function NewsList({ items, loading, title, emptyText, errorText }: Props) {
  const { t, i18n } = useTranslation();
  const heading = title ?? t('persona.news.title');
  const empty = emptyText ?? t('persona.news.empty');

  return (
    <div className="rounded-sm border border-border">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <h3 className="text-sm font-semibold">{heading}</h3>
      </div>

      {loading && items.length === 0 && (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <RefreshCw className="h-4 w-4 animate-spin" />
          {t('common.loading')}
        </div>
      )}

      {!loading && errorText && (
        <div className="px-4 py-3 text-sm text-destructive">
          {errorText}
        </div>
      )}

      {!loading && !errorText && items.length === 0 && (
        <div className="py-8 text-center text-sm text-muted-foreground">
          {empty}
        </div>
      )}

      {items.length > 0 && (
        <div className="divide-y divide-border">
          {items.map((item) => {
            const href = safeExternalUrl(item.url);
            const content = (
              <div className="flex-1 min-w-0">
                <div className="flex items-start gap-2">
                  <h4 className="text-sm font-medium leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                    {item.title}
                  </h4>
                  {href && (
                    <ExternalLink className="h-3 w-3 shrink-0 mt-0.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                  )}
                </div>
                {item.snippet && (
                  <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                    {item.snippet}
                  </p>
                )}
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="inline-flex items-center rounded-sm border border-border px-1.5 py-px text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {item.provider ?? item.source}
                  </span>
                  {item.publishedAt && (
                    <span className="text-[10px] text-muted-foreground/60">
                      {relativeTime(item.publishedAt, i18n.language)}
                    </span>
                  )}
                </div>
              </div>
            );

            return href ? (
              <a
                key={item.id}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex gap-3 px-4 py-3 hover:bg-muted/40 transition-colors group"
              >
                {content}
              </a>
            ) : (
              <div key={item.id} className="flex gap-3 px-4 py-3">
                {content}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
