import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePersonaStore } from '@/stores/persona';
import { PersonaForm } from '@/features/persona/components/PersonaForm';
import { PersonaDocumentPanel } from '@/features/persona/components/PersonaDocumentPanel';
import { ErrorMessage } from '@/components/ErrorMessage';
import { ArrowLeft } from 'lucide-react';
import { ROUTES } from '@/constants';
import type { CreatePersonaRequest, UpdatePersonaRequest } from '@/types/persona';

export function PersonaEditPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { personas, fetchPersonas, createPersona, updatePersona } = usePersonaStore();
  const [error, setError] = useState<string | null>(null);

  const isNew = !id || id === 'new';

  useEffect(() => {
    if (personas.length === 0) fetchPersonas();
  }, []);

  const persona = isNew ? null : personas.find((p) => p.id === id) ?? null;

  const handleSave = async (req: CreatePersonaRequest) => {
    setError(null);
    try {
      const created = await createPersona(req);
      navigate(`/persona/edit/${created.id}`, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create');
    }
  };

  const handleUpdate = async (personaId: string, req: UpdatePersonaRequest) => {
    setError(null);
    try {
      await updatePersona(personaId, req);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update');
    }
  };

  if (!isNew && !persona && personas.length > 0) {
    return <ErrorMessage message={t('persona.notFound')} />;
  }

  return (
    <main className="h-full flex flex-col max-w-[720px] mx-auto px-4 py-6">
      <div className="shrink-0">
        <button
          onClick={() => navigate(ROUTES.PERSONA_EDIT)}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors mb-4"
        >
          <ArrowLeft className="h-3 w-3" />
          {t('persona.backToList')}
        </button>

        <h1 className="text-xl font-semibold mb-6">
          {isNew ? t('persona.form.create') : persona?.name}
        </h1>

        {error && <div className="mb-4"><ErrorMessage message={error} /></div>}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-none">
        <PersonaForm
          editing={persona}
          onSave={handleSave}
          onUpdate={handleUpdate}
          onCancel={() => navigate(ROUTES.PERSONA_EDIT)}
        >
          {!isNew && persona && (
            <PersonaDocumentPanel personaId={persona.id} />
          )}
        </PersonaForm>
      </div>
    </main>
  );
}
