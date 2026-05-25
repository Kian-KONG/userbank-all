import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePersonaStore } from '@/stores/persona';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ErrorMessage } from '@/components/ErrorMessage';
import { Button } from '@/components/ui/button';
import { Plus, ChevronRight } from 'lucide-react';
import { ROUTES } from '@/constants';

export function PersonaEditList() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { personas, loading, error, fetchPersonas } = usePersonaStore();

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
    <main className="mx-auto max-w-[720px] px-4 py-6 h-full overflow-y-auto">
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

      <div className="space-y-1">
        {personas.map((p) => (
          <button
            key={p.id}
            onClick={() => navigate(`/persona/edit/${p.id}`)}
            className="w-full flex items-center gap-4 px-4 py-3 rounded-lg text-left hover:bg-accent transition-colors group"
          >
            <PersonaAvatar persona={p} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{p.name}</p>
              {p.description && (
                <p className="text-xs text-muted-foreground truncate">{p.description}</p>
              )}
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
          </button>
        ))}
      </div>
    </main>
  );
}
