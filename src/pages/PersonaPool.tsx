import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePersonaStore } from '@/stores/persona';
import { PersonaPoolCard } from '@/features/persona/components/PersonaPoolCard';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { AppTopBar } from '@/components/AppTopBar';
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
    const s = personas.filter((p) => p.source === 'seed');
    const u = personas.filter((p) => p.source !== 'seed');
    return { seeded: s, user: u };
  }, [personas]);

  if (loading) {
    return (
      <div className="flex justify-center py-16 h-full">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="shrink-0 h-16 bg-gradient-to-r from-[#fce7f3]/30 via-[#dbeafe]/30 to-[#fef9c3]/20" />
      <AppTopBar />

      <main className="flex-1 overflow-y-auto scrollbar-none mx-auto w-full max-w-6xl px-6 lg:px-10 py-8">
        <div className="mb-8 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">{t('nav.personaLibrary')}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{t('persona.pool.subtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT)}>
              <Pencil className="h-4 w-4" />
              {t('persona.pool.manage')}
            </Button>
            <Button size="sm" onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)}>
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
          <section className="mb-10">
            <h2 className="mb-4 text-lg font-bold">{t('persona.pool.builtIn')}</h2>
            <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {seeded.map((p) => (
                <PersonaPoolCard
                  key={p.id}
                  persona={p}
                  onClick={() => navigate(`${ROUTES.PERSONA_CHAT}?persona=${p.id}`)}
                />
              ))}
            </div>
          </section>
        )}

        {user.length > 0 && (
          <section className="mb-8">
            <h2 className="mb-4 text-lg font-bold">{t('persona.pool.yourPersonas')}</h2>
            <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {user.map((p) => (
                <PersonaPoolCard
                  key={p.id}
                  persona={p}
                  onClick={() => navigate(`${ROUTES.PERSONA_CHAT}?persona=${p.id}`)}
                />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
