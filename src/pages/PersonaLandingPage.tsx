import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppTopBar } from '@/components/AppTopBar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { CreatePersonaCard } from '@/features/persona/components/CreatePersonaCard';
import { NorthStarCard } from '@/features/persona/components/NorthStarCard';
import { usePersonasQuery } from '@/features/persona/hooks/usePersonaQueries';
import { ROUTES } from '@/constants';

export function PersonaLandingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const personasQuery = usePersonasQuery();
  const personas = personasQuery.data ?? [];
  const loading = personasQuery.isPending && personas.length === 0;

  const northStarPersonas = useMemo(() => {
    const seeded = personas.filter((p) => p.source === 'seed');
    const source = seeded.length > 0 ? seeded : personas;
    return source;
  }, [personas]);

  const startChat = (personaId: string) => {
    navigate(`${ROUTES.PERSONA_CHAT}?persona=${personaId}`);
  };

  if (loading && personas.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <AppTopBar />

      <main className="flex-1 overflow-y-auto scrollbar-none py-8 pl-8 pr-6">
        <section className="w-full pb-8">
          <h2 className="mb-6 text-left text-lg font-bold">{t('landing.northStar.title')}</h2>
          <div className="flex flex-wrap justify-start gap-6">
            {northStarPersonas.map((persona) => (
              <NorthStarCard
                key={persona.id}
                persona={persona}
                label={persona.traits?.style?.slice(0, 20) || t('landing.northStar.defaultLabel')}
                onClick={() => startChat(persona.id)}
              />
            ))}
            <CreatePersonaCard onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)} />
          </div>
        </section>
      </main>
    </div>
  );
}
