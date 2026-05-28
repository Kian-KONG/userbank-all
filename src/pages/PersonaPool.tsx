import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePersonaStore } from '@/stores/persona';
import { PersonaPoolCard } from '@/features/persona/components/PersonaPoolCard';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { Button } from '@/components/ui/button';
import { Pencil, Plus } from 'lucide-react';
import { ROUTES } from '@/constants';

export function PersonaPool() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { personas, loading, fetchPersonas } = usePersonaStore();

  useEffect(() => {
    fetchPersonas();
  }, [fetchPersonas]);

  const { seeded, user } = useMemo(() => {
    const s = personas.filter(p => p.source === 'seed');
    const u = personas.filter(p => p.source !== 'seed');
    return { seeded: s, user: u };
  }, [personas]);

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto scrollbar-none">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-[1.25rem] font-bold">{t('persona.pool.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('persona.pool.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT)}
          >
            <Pencil className="h-4 w-4" />
            {t('persona.pool.manage')}
          </Button>
          <Button
            size="sm"
            onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)}
          >
            <Plus className="h-4 w-4" />
            {t('persona.pool.new')}
          </Button>
        </div>
      </div>

      {personas.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <p className="text-muted-foreground mb-4">{t('persona.pool.emptyDesc')}</p>
          <Button onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)}>
            <Plus className="h-4 w-4" />
            {t('persona.pool.createFirst')}
          </Button>
        </div>
      )}

      {seeded.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-base font-semibold">{t('persona.pool.builtIn')}</h2>
          <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {seeded.map((p) => (
              <PersonaPoolCard
                key={p.id}
                persona={p}
                onClick={() => navigate(`/persona/chat?persona=${p.id}`)}
              />
            ))}
          </div>
        </section>
      )}

      {user.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-base font-semibold">{t('persona.pool.yourPersonas')}</h2>
          <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {user.map((p) => (
              <PersonaPoolCard
                key={p.id}
                persona={p}
                onClick={() => navigate(`/persona/chat?persona=${p.id}`)}
              />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
