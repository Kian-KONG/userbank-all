import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { ErrorMessage } from '@/components/ErrorMessage';
import { NewsList } from '@/components/news/NewsList';
import { Button } from '@/components/ui/button';
import { PersonaDocumentPanel } from '@/features/persona/components/PersonaDocumentPanel';
import { PersonaForm } from '@/features/persona/components/PersonaForm';
import {
  useCreatePersonaMutation,
  useDeletePersonaMutation,
  usePersonasQuery,
  useUpdatePersonaMutation,
} from '@/features/persona/hooks/usePersonaQueries';
import { getErrorMessage } from '@/lib/errors';
import { personaClient } from '@/services/persona-client';
import type { CreatePersonaRequest, UpdatePersonaRequest, PersonaNews } from '@/types/persona';

export function PersonaEditPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const personasQuery = usePersonasQuery();
  const createPersonaMutation = useCreatePersonaMutation();
  const updatePersonaMutation = useUpdatePersonaMutation();
  const deletePersonaMutation = useDeletePersonaMutation();
  const personas = personasQuery.data ?? [];
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<PersonaNews[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const newsRequestRef = useRef(0);

  const isNew = !id || id === 'new';
  const deleting = deletePersonaMutation.isPending;

  const persona = isNew ? null : personas.find((p) => p.id === id) ?? null;

  const loadNews = useCallback(async (personaId: string, enabled: boolean) => {
    const requestId = newsRequestRef.current + 1;
    newsRequestRef.current = requestId;
    setNews([]);
    setNewsError(null);

    if (!enabled) {
      setNewsLoading(false);
      return;
    }

    setNewsLoading(true);
    try {
      const items = await personaClient.getNews(personaId);
      if (newsRequestRef.current === requestId) {
        setNews(items);
      }
    } catch {
      if (newsRequestRef.current === requestId) {
        setNews([]);
        setNewsError(t('persona.news.loadError'));
      }
    } finally {
      if (newsRequestRef.current === requestId) {
        setNewsLoading(false);
      }
    }
  }, [t]);

  useEffect(() => {
    if (persona) {
      loadNews(persona.id, Boolean(persona.newsEnabled));
    } else {
      newsRequestRef.current += 1;
      setNews([]);
      setNewsError(null);
      setNewsLoading(false);
    }
  }, [persona?.id, persona?.newsEnabled, loadNews]);

  const handleSave = async (req: CreatePersonaRequest) => {
    setError(null);
    try {
      const created = await createPersonaMutation.mutateAsync(req);
      navigate(`/persona/management/${created.id}`, { replace: true });
    } catch (e) {
      setError(getErrorMessage(e, 'Failed to create the persona.'));
    }
  };

  const handleUpdate = async (personaId: string, req: UpdatePersonaRequest) => {
    setError(null);
    try {
      const updated = await updatePersonaMutation.mutateAsync({ id: personaId, request: req });
      await loadNews(updated.id, Boolean(updated.newsEnabled));
    } catch (e) {
      setError(getErrorMessage(e, 'Failed to update the persona.'));
    }
  };

  const handleDelete = async () => {
    if (!persona) return;
    try {
      await deletePersonaMutation.mutateAsync(persona.id);
      navigate(-1 as any);
    } catch (e) {
      setError(getErrorMessage(e, 'Failed to delete the persona.'));
    }
  };

  const loadError = personasQuery.error
    ? getErrorMessage(personasQuery.error, 'Failed to load personas.')
    : null;

  if (!isNew && loadError && personas.length === 0) {
    return <ErrorMessage message={loadError} />;
  }

  if (!isNew && !persona && personas.length > 0) {
    return <ErrorMessage message={t('persona.notFound')} />;
  }

  if (!isNew && !persona) {
    return (
      <main className="mx-auto max-w-[1120px] px-4 py-6">
        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1120px] px-4 py-6 h-full flex flex-col">
      <div className="shrink-0">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors mb-4"
        >
          <ArrowLeft className="h-3 w-3" />
          {t('persona.backToList')}
        </button>

        {error && <div className="mb-4"><ErrorMessage message={error} /></div>}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-none">
        <PersonaForm
          editing={persona}
          onSave={handleSave}
          onUpdate={handleUpdate}
          onCancel={() => navigate(-1)}
        >
          {!isNew && persona && (
            <>
              {(persona.newsEnabled || news.length > 0 || newsError) && (
                <div className="mt-6">
                  <NewsList items={news} loading={newsLoading} errorText={newsError} />
                </div>
              )}
              {persona.source !== 'seed' && (
                <PersonaDocumentPanel personaId={persona.id} />
              )}
              {persona.source !== 'seed' && (
                <div className="mt-6 border-t border-border pt-4">
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleDelete}
                    disabled={deleting}
                  >
                    {deleting ? '...' : t('persona.deletePersona')}
                  </Button>
                </div>
              )}
            </>
          )}
        </PersonaForm>
      </div>
    </main>
  );
}
