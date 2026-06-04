import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppTopBar } from '@/components/AppTopBar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { RecentlyChattedCard } from '@/features/persona/components/RecentlyChattedCard';
import { NorthStarCard } from '@/features/persona/components/NorthStarCard';
import { useConversationsQuery } from '@/features/chat/hooks/useConversationQueries';
import { usePersonasQuery } from '@/features/persona/hooks/usePersonaQueries';
import { ROUTES } from '@/constants';

export function PersonaLandingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [researchGoal, setResearchGoal] = useState('');

  const personasQuery = usePersonasQuery();
  const conversationsQuery = useConversationsQuery();
  const personas = personasQuery.data ?? [];
  const conversations = conversationsQuery.data ?? [];
  const loading = personasQuery.isPending && personas.length === 0;

  const personaMap = useMemo(() => {
    const map = new Map<string, (typeof personas)[number]>();
    for (const p of personas) map.set(p.id, p);
    return map;
  }, [personas]);

  const recentChats = useMemo(() => {
    return [...conversations]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 12)
      .map((conv) => ({
        conv,
        persona: conv.personaId ? personaMap.get(conv.personaId) : undefined,
      }))
      .filter((item): item is { conv: (typeof conversations)[number]; persona: NonNullable<typeof item.persona> } =>
        Boolean(item.persona),
      );
  }, [conversations, personaMap]);

  const northStarPersonas = useMemo(() => {
    const seeded = personas.filter((p) => p.source === 'seed');
    const source = seeded.length > 0 ? seeded : personas;
    return source;
  }, [personas]);

  const handleCreatePersona = () => {
    const params = researchGoal.trim()
      ? `?goal=${encodeURIComponent(researchGoal.trim())}`
      : '';
    navigate(`${ROUTES.PERSONA_MANAGEMENT_NEW}${params}`);
  };

  const startChat = (personaId: string, conversationId?: string) => {
    if (conversationId) {
      navigate(`${ROUTES.PERSONA_CHAT}/${conversationId}?persona=${personaId}`);
      return;
    }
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
        <section className="mx-auto max-w-[42rem] text-center">
          <h1 className="font-serif text-3xl lg:text-4xl font-normal text-foreground leading-tight">
            {t('landing.hero.title')}
          </h1>

          <div className="mt-8 rounded-md border border-border bg-background p-4 shadow-sm text-left">
            <textarea
              value={researchGoal}
              onChange={(e) => setResearchGoal(e.target.value)}
              placeholder={t('landing.hero.placeholder')}
              rows={4}
              className="w-full resize-none bg-transparent text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <div className="flex justify-end pt-3">
              <button
                type="button"
                onClick={handleCreatePersona}
                className="rounded-md bg-[var(--color-brand-secondary)] px-5 py-2 text-sm font-medium text-on-dark hover:opacity-90 transition-opacity"
              >
                {t('landing.hero.create')}
              </button>
            </div>
          </div>
        </section>

        {recentChats.length > 0 && (
          <section className="mt-12 w-full">
            <h2 className="mb-4 text-left text-lg font-bold">{t('landing.recent.title')}</h2>
            <div className="flex flex-wrap justify-start gap-4">
              {recentChats.map(({ conv, persona }) => (
                <RecentlyChattedCard
                  key={conv.id}
                  conversation={conv}
                  persona={persona}
                  onContinue={() => startChat(persona.id, conv.id)}
                />
              ))}
            </div>
          </section>
        )}

        {northStarPersonas.length > 0 && (
          <section
            className={`w-full pb-8 ${recentChats.length > 0 ? 'mt-10' : 'mt-12'}`}
          >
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
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
