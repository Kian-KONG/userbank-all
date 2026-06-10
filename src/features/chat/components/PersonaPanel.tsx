import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { usePersonaDocumentsQuery } from '@/features/persona/hooks/usePersonaDocumentQueries';
import { usePersonaNewsQuery } from '@/features/persona/hooks/usePersonaNewsQuery';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { PersonaTag } from '@/components/PersonaTag';
import { cn } from '@/lib/utils';
import { audienceStyleForPersona } from '@/lib/interview-style';
import { useChatStore } from '@/stores/chat';
import { ChatOutputSection } from './ChatOutputSection';
import { isOrgPersona, type Persona } from '@/types/persona';

interface Props {
  persona: Persona;
  activeConversationId?: string | null;
}

function formatNewsDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function PersonaPanel({ persona, activeConversationId }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const interviewStyle = useChatStore((s) => s.interviewStyle);
  const personaAudience = audienceStyleForPersona(persona, interviewStyle);
  const traits = persona.traits;
  const documentsQuery = usePersonaDocumentsQuery(persona.id);
  const documents = documentsQuery.data ?? [];
  const newsQuery = usePersonaNewsQuery(
    persona.id,
    Boolean(persona.newsEnabled) || isOrgPersona(persona),
  );
  const news = newsQuery.data ?? [];
  const newsLoading = newsQuery.isPending;
  const newsError = newsQuery.error ? t('persona.news.loadError') : null;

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
    if (traits?.location?.trim()) {
      tags.push(traits.location.trim());
    }
    return tags;
  }, [traits, t]);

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
    if (documents.length > 0) {
      const isSegmentationFile = (filename: string) => filename.includes('Segmentation');
      const sorted = [...documents].sort((a, b) => {
        const aIsSegmentation = isSegmentationFile(a.filename);
        const bIsSegmentation = isSegmentationFile(b.filename);
        if (aIsSegmentation && !bIsSegmentation) return 1;
        if (!aIsSegmentation && bIsSegmentation) return -1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      return sorted.map((doc) => ({
        id: doc.id,
        text: doc.filename,
        date: formatNewsDate(doc.createdAt),
      }));
    }

    const items =
      (traits?.preferences?.length ? traits.preferences : undefined) ??
      (traits?.goals?.length ? traits.goals : undefined) ??
      (traits?.expertise?.length ? traits.expertise : undefined) ??
      (persona.context?.topics?.length ? persona.context.topics : undefined) ??
      [];
    if (items.length === 0) return [];
    return items.slice(0, 4).map((text, i) => ({
      id: `${text}-${i}`,
      text,
      date: formatNewsDate(new Date(Date.now() - i * 86400000 * 7).toISOString()),
    }));
  }, [documents, traits, persona.context?.topics]);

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

        <div className="mt-2 flex min-w-0 flex-wrap gap-1.5">
          {metaTags.map((tag) => (
            <PersonaTag key={tag} title={tag} audience={personaAudience}>
              {tag}
            </PersonaTag>
          ))}
        </div>

        {(persona.description || traits?.style) && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-bold">{t('chat.personaPanel.personaDescription')}</h3>
            <div className="text-sm leading-relaxed text-foreground/90">
              {persona.description && <p>{persona.description}</p>}
              {traits?.style && (
                <p className={cn(persona.description && 'mt-3', 'italic text-muted-foreground')}>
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
          <h3 className="text-sm font-bold mb-3">{t('chat.theyKnow.title')}</h3>
          {documentsQuery.isPending && (
            <p className="text-xs text-muted-foreground">{t('common.loading')}</p>
          )}
          {!documentsQuery.isPending && theyKnowItems.length === 0 && (
            <p className="text-xs text-muted-foreground">{t('chat.theyKnow.empty')}</p>
          )}
          <ul className="space-y-2">
            {theyKnowItems.map((item) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-3 text-sm"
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

        <ChatOutputSection
          conversationId={activeConversationId}
          audience={personaAudience}
        />
      </div>
    </div>
  );
}
