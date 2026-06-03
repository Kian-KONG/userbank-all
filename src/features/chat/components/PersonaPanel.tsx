import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { personaClient } from '@/services/persona-client';
import { hashCode } from '@/lib/avatar-utils';
import { useChatStore } from '@/stores/chat';
import { INTERVIEW_THEME } from '@/lib/interview-style';
import type { Persona, PersonaNews } from '@/types/persona';

interface Props {
  persona: Persona;
}

function formatNewsDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function PersonaPanel({ persona }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const interviewStyle = useChatStore((s) => s.interviewStyle);
  const theme = INTERVIEW_THEME[interviewStyle];
  const traits = persona.traits;
  const [news, setNews] = useState<PersonaNews[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  const metaTags = useMemo(() => {
    const seed = hashCode(persona.name);
    const cities = ['Austin', 'Berlin', 'Shanghai', 'London', 'Tokyo'];
    return [
      String(28 + (seed % 20)),
      seed % 2 === 0 ? t('chat.personaMeta.male') : t('chat.personaMeta.female'),
      cities[seed % cities.length],
    ];
  }, [persona.name, t]);

  const hashtagTags = useMemo(() => {
    const fromTraits = [
      ...(traits?.expertise ?? []),
      ...(persona.context?.topics ?? []),
    ].slice(0, 6);
    if (fromTraits.length > 0) {
      return fromTraits.map((tag) => (tag.startsWith('#') ? tag : `#${tag.replace(/\s+/g, '')}`));
    }
    return [`#${persona.name.replace(/\s+/g, '')}`, '#Innovation', '#Leadership'];
  }, [traits, persona]);

  const theyKnowItems = useMemo(() => {
    const items = traits?.preferences ?? traits?.goals ?? [];
    if (items.length > 0) {
      return items.slice(0, 4).map((text, i) => ({
        text,
        date: formatNewsDate(new Date(Date.now() - i * 86400000 * 7).toISOString()),
      }));
    }
    return [
      { text: t('chat.theyKnow.mock1'), date: 'Oct 12' },
      { text: t('chat.theyKnow.mock2'), date: 'Sep 28' },
    ];
  }, [traits, t]);

  useEffect(() => {
    let cancelled = false;
    setNews([]);
    setNewsError(null);

    if (!persona.newsEnabled) {
      setNewsLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setNewsLoading(true);
    personaClient
      .getNews(persona.id)
      .then((items) => {
        if (!cancelled) setNews(items);
      })
      .catch(() => {
        if (!cancelled) {
          setNews([]);
          setNewsError(t('persona.news.loadError'));
        }
      })
      .finally(() => {
        if (!cancelled) setNewsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [persona.id, persona.newsEnabled, t]);

  return (
    <div className="h-full flex flex-col bg-sidebar">
      <div className="flex-1 overflow-y-auto scrollbar-none px-5 py-5">
        <div className="flex flex-col items-center text-center">
          <PersonaAvatar persona={persona} size="md" audience={interviewStyle} />
          <div className="mt-3 flex items-center justify-center gap-1.5">
            <h2 className="text-lg font-bold">{persona.name}</h2>
            <button
              onClick={() => navigate(`/persona/management/${persona.id}`)}
              className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-hover transition-colors shrink-0"
              aria-label={t('persona.form.edit')}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {metaTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center rounded-[var(--radius-pill)] border border-border bg-background px-2.5 py-0.5 text-xs text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        {persona.description && (
          <div className="mt-5 text-sm leading-relaxed text-foreground/90">
            <p>{persona.description}</p>
            {traits?.style && (
              <p className="mt-3 italic text-muted-foreground">&ldquo;{traits.style}&rdquo;</p>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-1.5">
          {hashtagTags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium"
              style={{ backgroundColor: theme.soft, color: theme.solid }}
            >
              {tag}
            </span>
          ))}
        </div>

        <section className="mt-6">
          <h3 className="text-sm font-bold mb-3">{t('chat.theyKnow.title')}</h3>
          <ul className="space-y-2">
            {theyKnowItems.map((item) => (
              <li
                key={item.text}
                className="flex items-start justify-between gap-3 text-sm border-b border-border/50 pb-2 last:border-0"
              >
                <span className="text-foreground/90">{item.text}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{item.date}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-6">
          <h3 className="text-sm font-bold mb-3">{t('persona.news.title')}</h3>
          {newsLoading && (
            <p className="text-xs text-muted-foreground">{t('common.loading')}</p>
          )}
          {newsError && <p className="text-xs text-destructive">{newsError}</p>}
          {!newsLoading && !newsError && news.length === 0 && (
            <p className="text-xs text-muted-foreground">{t('persona.news.empty')}</p>
          )}
          <ul className="space-y-2">
            {news.slice(0, 5).map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-3 text-sm border-b border-border/50 pb-2 last:border-0"
              >
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground/90 hover:text-link line-clamp-2"
                >
                  {item.title}
                </a>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatNewsDate(item.publishedAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {traits && (
          <section className="mt-6 space-y-3 pb-2">
            {traits.expertise && traits.expertise.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1.5">
                  {t('persona.traits.expertise')}
                </p>
                <div className="flex flex-wrap gap-1">
                  {traits.expertise.map((e) => (
                    <Badge key={e} variant="default" className="text-xs normal-case">
                      {e}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="mt-6 pt-4 border-t border-border">
          <h3 className="text-sm font-bold text-muted-foreground">{t('chat.output.title')}</h3>
        </section>
      </div>
    </div>
  );
}
