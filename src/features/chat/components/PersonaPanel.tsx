import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { NewsList } from '@/components/news/NewsList';
import { personaClient } from '@/services/persona-client';
import type { Persona, PersonaNews } from '@/types/persona';

interface Props {
  persona: Persona;
}

export function PersonaPanel({ persona }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const traits = persona.traits;
  const [news, setNews] = useState<PersonaNews[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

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
    personaClient.getNews(persona.id)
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
    <div className="h-full flex flex-col bg-background border-l border-border lg:border-l-0">
      <div className="flex-1 overflow-y-auto scrollbar-none">
        <div className="p-5 flex flex-col items-center">
          <PersonaAvatar persona={persona} size="md" />

          <div className="flex items-center justify-center gap-1.5 mt-2">
            <h2 className="text-base font-semibold truncate">{persona.name}</h2>
            <button
              onClick={() => navigate(`/persona/management/${persona.id}`)}
              className="h-6 w-6 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-hover transition-colors shrink-0"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
          {persona.description && (
            <p className="text-sm text-muted-foreground text-center mt-1">{persona.description}</p>
          )}
        </div>

        {traits && (
          <div className="px-5 pb-5 space-y-3">
            {traits.identity && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  {t('persona.traits.identity')}
                </p>
                <p className="text-sm">{traits.identity}</p>
              </div>
            )}
            {traits.expertise && traits.expertise.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">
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
            {traits.preferences && traits.preferences.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  {t('persona.traits.preferences')}
                </p>
                <div className="flex flex-wrap gap-1">
                  {traits.preferences.map((p) => (
                    <Badge key={p} variant="default" className="text-xs normal-case">
                      {p}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {traits.goals && traits.goals.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  {t('persona.traits.goals')}
                </p>
                <div className="flex flex-wrap gap-1">
                  {traits.goals.map((g) => (
                    <Badge key={g} variant="default" className="text-xs normal-case">
                      {g}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {traits.style && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  {t('persona.traits.style')}
                </p>
                <p className="text-sm">{traits.style}</p>
              </div>
            )}
          </div>
        )}
        {(persona.newsEnabled || news.length > 0 || newsError) && (
          <div className="px-5 pb-5">
            <NewsList items={news} loading={newsLoading} errorText={newsError} />
          </div>
        )}
      </div>
    </div>
  );
}
