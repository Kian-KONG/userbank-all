import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { useAllKnowledgeDocuments } from '@/features/knowledge/hooks/useKnowledgeDocuments';
import { personaDisplayDescription } from '@/features/persona/lib/persona-display';
import { usePersonaNewsQuery } from '@/features/persona/hooks/usePersonaNewsQuery';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { PersonaTag } from '@/components/PersonaTag';
import { PersonaMarketFlags } from '@/features/persona/components/PersonaMarketFlags';
import { audienceStyleForPersona } from '@/lib/interview-style';
import { parsePersonaMarkets } from '@/lib/markets';
import { cn } from '@/lib/utils';
import { useChatStore } from '@/stores/chat';
import { isOrgPersona, type Persona } from '@/types/persona';
import { ChatOutputSection } from './ChatOutputSection';

interface Props {
  persona: Persona;
  activeConversationId?: string | null;
}

function formatNewsDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function OverflowHoverText({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [tip, setTip] = useState<{ left: number; top: number } | null>(null);

  return (
    <>
      <span
        ref={ref}
        className={cn('min-w-0 flex-1 truncate', className)}
        onMouseEnter={() => {
          const el = ref.current;
          if (!el || el.scrollWidth <= el.clientWidth + 1) return;
          const rect = el.getBoundingClientRect();
          const maxWidth = 320;
          const left = Math.min(rect.left, window.innerWidth - maxWidth - 16);
          setTip({ left: Math.max(16, left), top: rect.bottom + 6 });
        }}
        onMouseLeave={() => setTip(null)}
      >
        {text}
      </span>
      {tip
        ? createPortal(
            <div
              role="tooltip"
              className="pointer-events-none fixed z-50 max-w-xs break-words rounded-[8px] bg-popover px-2.5 py-1.5 text-xs leading-snug text-popover-foreground shadow-md"
              style={{ left: tip.left, top: tip.top }}
            >
              {text}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export function PersonaPanel({ persona, activeConversationId }: Props) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const interviewStyle = useChatStore((s) => s.interviewStyle);
  const personaAudience = audienceStyleForPersona(persona, interviewStyle);
  const traits = persona.traits;
  const knowledgeQuery = useAllKnowledgeDocuments();
  const knowledgeDocuments = knowledgeQuery.data ?? [];
  const newsEnabled = Boolean(persona.newsEnabled);
  const newsQuery = usePersonaNewsQuery(persona.id, newsEnabled);
  const news = newsQuery.data ?? [];
  // Disabled queries stay isPending forever in TanStack Query — only show loading while fetching.
  const newsLoading = newsEnabled && newsQuery.isFetching;
  const newsError = newsEnabled && newsQuery.error ? t('persona.news.loadError') : null;
  const description = personaDisplayDescription(persona, i18n.language);

  const metaTags = useMemo(() => {
    const tags: string[] = [];
    if (typeof traits?.age === 'number' && traits.age > 0) {
      tags.push(String(traits.age));
    }
    if (traits?.gender === 'male') {
      tags.push(t('chat.personaMeta.male'));
    } else if (traits?.gender === 'female') {
      tags.push(t('chat.personaMeta.female'));
    }
    return tags;
  }, [traits, t]);
  const hasMarkets = parsePersonaMarkets(traits?.markets).length > 0;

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
    const indexed = knowledgeDocuments.filter(
      (doc) => doc.status === 'completed' || doc.status === 'partial',
    );
    if (indexed.length === 0) {
      return [];
    }

    const sorted = [...indexed].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    return sorted.map((doc) => ({
      id: doc.id,
      text: doc.filename,
      date: formatNewsDate(doc.createdAt),
    }));
  }, [knowledgeDocuments]);

  return (
    <div className="h-full flex flex-col bg-sidebar">
      <div className="min-w-0 flex-1 overflow-y-auto scrollbar-none px-8 py-3 text-left">
        <div className="flex items-center gap-3">
          <PersonaAvatar persona={persona} size="sm" audience={personaAudience} />
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <h2 className="truncate text-lg font-bold">{persona.name}</h2>
            {!isOrgPersona(persona) && (
              <button
                type="button"
                onClick={() => navigate(`/persona/management/${persona.id}`)}
                className="h-6 w-6 inline-flex shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-hover hover:text-foreground transition-colors"
                aria-label={t('persona.form.edit')}
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {(metaTags.length > 0 || hasMarkets) && (
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
            {metaTags.map((tag) => (
              <PersonaTag key={tag} title={tag} audience={personaAudience}>
                {tag}
              </PersonaTag>
            ))}
            <PersonaMarketFlags persona={persona} className="justify-start" />
          </div>
        )}

        {(description || traits?.style) && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-bold">{t('chat.personaPanel.personaDescription')}</h3>
            <div className="text-sm leading-relaxed text-foreground/90">
              {description && <p>{description}</p>}
              {traits?.style && (
                <p className={cn(description && 'mt-3', 'italic text-muted-foreground')}>
                  &ldquo;{traits.style}&rdquo;
                </p>
              )}
            </div>
          </section>
        )}

        <section className="mt-4">
          <h3 className="mb-2 text-sm font-bold">{t('chat.personaPanel.highlightTags')}</h3>
          <div className="flex min-w-0 flex-wrap gap-1.5">
          {hashtagTags.map((tag) => (
            <PersonaTag
              key={tag}
              className="font-medium"
              audience={personaAudience}
            >
              {tag}
            </PersonaTag>
          ))}
          </div>
        </section>

        <section className="mt-6">
          <h3 className="text-sm font-bold mb-1">{t('chat.theyKnow.title')}</h3>
          <p className="mb-3 text-xs text-muted-foreground">{t('chat.theyKnow.caption')}</p>
          {knowledgeQuery.isPending && (
            <p className="text-xs text-muted-foreground">{t('common.loading')}</p>
          )}
          {!knowledgeQuery.isPending && theyKnowItems.length === 0 && (
            <p className="text-xs text-muted-foreground">{t('chat.theyKnow.empty')}</p>
          )}
          <ul className="space-y-2">
            {theyKnowItems.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <OverflowHoverText text={item.text} className="text-foreground/90" />
                <span className="shrink-0 text-xs text-muted-foreground">{item.date}</span>
              </li>
            ))}
          </ul>
        </section>

        {newsEnabled && (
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
                  className="flex items-start justify-between gap-3 text-sm"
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
        )}

        <ChatOutputSection
          conversationId={activeConversationId}
          audience={personaAudience}
        />
      </div>
    </div>
  );
}
