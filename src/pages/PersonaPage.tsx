import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePersonaStore } from '@/stores/persona';
import { PersonaCard } from '@/features/persona/components/PersonaCard';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';
import { ROUTES } from '@/constants';

export function PersonaPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { personas, loading, error, fetchPersonas, deletePersona } = usePersonaStore();

  useEffect(() => {
    fetchPersonas();
  }, [fetchPersonas]);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
      <div className="mb-6 flex items-center justify-between border-b border-border pb-4">
        <h1 className="text-xl font-semibold">
          {t('persona.heading')} ({personas.length})
        </h1>
        <Button size="sm" onClick={() => navigate(ROUTES.PERSONA_EDIT_NEW)}>
          <Plus className="h-4 w-4" />
          {t('persona.newButton')}
        </Button>
      </div>

      {error && <div className="mb-4"><ErrorMessage message={error} /></div>}

      {personas.length === 0 && (
        <p className="py-12 text-center text-muted-foreground">
          {t('persona.empty')}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {personas.map((p) => (
          <PersonaCard
            key={p.id}
            persona={p}
            onClick={() => navigate(`/persona/edit/${p.id}`)}
            onDelete={deletePersona}
          />
        ))}
      </div>
    </main>
  );
}
