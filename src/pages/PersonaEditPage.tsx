import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { ROUTES } from '@/constants';
import { ErrorMessage } from '@/components/ErrorMessage';
import { NewsList } from '@/components/news/NewsList';
import { Button } from '@/components/ui/button';
import { PersonaDocumentPanel } from '@/features/persona/components/PersonaDocumentPanel';
import { PersonaForm } from '@/features/persona/components/PersonaForm';
import { usePersonaNewsQuery } from '@/features/persona/hooks/usePersonaNewsQuery';
import {
  useCreatePersonaMutation,
  useDeletePersonaMutation,
  usePersonasQuery,
  useUpdatePersonaMutation,
} from '@/features/persona/hooks/usePersonaQueries';
import { getErrorMessage } from '@/lib/errors';
import { isOrgPersona, type CreatePersonaRequest, type UpdatePersonaRequest } from '@/types/persona';
import { useCanEditSystemPrompt } from '@/features/auth/hooks/useOrgFeatures';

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
  const canEditSystemPrompt = useCanEditSystemPrompt();

  const isNew = !id || id === 'new';
  const deleting = deletePersonaMutation.isPending;

  const persona = isNew ? null : personas.find((p) => p.id === id) ?? null;
  const newsQuery = usePersonaNewsQuery(persona?.id, Boolean(persona?.newsEnabled));
  const news = newsQuery.data ?? [];
  const newsLoading = newsQuery.isPending;
  const newsError = newsQuery.error ? t('persona.news.loadError') : null;

  const handleSave = async (req: CreatePersonaRequest) => {
    setError(null);
    try {
      const created = await createPersonaMutation.mutateAsync(req);
      navigate(`/persona/management/${created.id}`, { replace: true });
    } catch (e) {
      setError(getErrorMessage(e, t('errors.personaCreate')));
    }
  };

  const handleUpdate = async (personaId: string, req: UpdatePersonaRequest) => {
    setError(null);
    try {
      await updatePersonaMutation.mutateAsync({ id: personaId, request: req });
    } catch (e) {
      setError(getErrorMessage(e, t('errors.personaUpdate')));
    }
  };

  const handleDelete = async () => {
    if (!persona) return;
    try {
      await deletePersonaMutation.mutateAsync(persona.id);
      navigate(-1);
    } catch (e) {
      setError(getErrorMessage(e, t('errors.personaDelete')));
    }
  };

  const loadError = personasQuery.error
    ? getErrorMessage(personasQuery.error, t('errors.personasLoad'))
    : null;

  if (!isNew && loadError && personas.length === 0) {
    return <ErrorMessage message={loadError} />;
  }

  if (!isNew && persona && isOrgPersona(persona)) {
    return (
      <main className="mx-auto max-w-[1120px] px-4 py-6">
        <button
          onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT)}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors mb-4"
        >
          <ArrowLeft className="h-3 w-3" />
          {t('persona.backToList')}
        </button>
        <ErrorMessage message={t('persona.orgNotEditable')} />
      </main>
    );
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
          showSystemPrompt={canEditSystemPrompt}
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
                    {deleting ? t('common.loading') : t('persona.deletePersona')}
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
