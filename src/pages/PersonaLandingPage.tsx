import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppTopBar } from '@/components/AppTopBar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { useConversationsQuery } from '@/features/chat/hooks/useConversationQueries';
import { CreatePersonaCard } from '@/features/persona/components/CreatePersonaCard';
import { NorthStarCard } from '@/features/persona/components/NorthStarCard';
import { usePersonasQuery } from '@/features/persona/hooks/usePersonaQueries';
import { summarizeAllPersonaConversations } from '@/lib/conversation-stats';
import { ROUTES } from '@/constants';
import type { Persona } from '@/types/persona';

function PersonaCardGrid({
  personas,
  conversationStats,
  onPersonaClick,
  trailing,
}: {
  personas: Persona[];
  conversationStats: Map<string, { count: number; lastUpdatedAt: string | null }>;
  onPersonaClick: (personaId: string) => void;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap justify-start gap-6">
      {personas.map((persona) => {
        const stats = conversationStats.get(persona.id);
        return (
          <NorthStarCard
            key={persona.id}
            persona={persona}
            conversationCount={stats?.count}
            lastConversationAt={stats?.lastUpdatedAt}
            onClick={() => onPersonaClick(persona.id)}
          />
        );
      })}
      {trailing}
    </div>
  );
}

export function PersonaLandingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const personasQuery = usePersonasQuery();
  const conversationsQuery = useConversationsQuery();
  const personas = personasQuery.data ?? [];
  const conversations = conversationsQuery.data ?? [];
  const loading = personasQuery.isPending && personas.length === 0;

  const conversationStats = useMemo(
    () => summarizeAllPersonaConversations(
      conversations,
      personas.map((persona) => persona.id),
    ),
    [conversations, personas],
  );

  const orgPersonas = useMemo(
    () => personas.filter((p) => p.source === 'seed'),
    [personas],
  );

  const userPersonas = useMemo(
    () =>
      personas
        .filter((p) => p.source !== 'seed')
        .sort((a, b) => b.createdAt - a.createdAt),
    [personas],
  );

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
      <AppTopBar personas={personas} />

      <main className="flex-1 overflow-y-auto scrollbar-none pt-2 pb-8 pl-8 pr-6">
        <section className="w-full pb-10">
          <h2 className="mb-6 text-left text-[16px] font-bold">{t('landing.northStar.orgTitle')}</h2>
          <PersonaCardGrid
            personas={orgPersonas}
            conversationStats={conversationStats}
            onPersonaClick={startChat}
          />
        </section>

        <section className="w-full pb-8">
          <h2 className="mb-6 text-left text-[16px] font-bold">
            {t('landing.northStar.recentCreatedTitle')}
          </h2>
          <PersonaCardGrid
            personas={userPersonas}
            conversationStats={conversationStats}
            onPersonaClick={startChat}
            trailing={
              <CreatePersonaCard onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)} />
            }
          />
        </section>
      </main>
    </div>
  );
}
