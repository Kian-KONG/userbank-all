import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppDispatch } from '@/app/hooks';
import { AppTopBar } from '@/components/AppTopBar';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { PageScrollArea, PageSection } from '@/components/PageChrome';
import { useConversationsQuery } from '@/features/chat/hooks/useConversationQueries';
import { startDraftConversation } from '@/features/chat/model/chat-slice';
import { CreatePersonaCard } from '@/features/persona/components/CreatePersonaCard';
import { NorthStarCard } from '@/features/persona/components/NorthStarCard';
import { usePersonasQuery } from '@/features/persona/hooks/usePersonaQueries';
import { summarizeAllPersonaConversations } from '@/lib/conversation-stats';
import { segmentToInterviewStyle } from '@/lib/interview-style';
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
  const dispatch = useAppDispatch();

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
    const persona = personas.find((p) => p.id === personaId);
    const stats = conversationStats.get(personaId);
    if (!stats?.count) {
      const style = segmentToInterviewStyle(persona?.traits?.segment) ?? 'interview_b2b';
      dispatch(startDraftConversation({ personaIds: [personaId], style }));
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
      <AppTopBar personas={personas} />

      <PageScrollArea className="flex-1 pt-2 pb-8">
        <PageSection title={t('landing.northStar.orgTitle')} className="pb-10">
          <PersonaCardGrid
            personas={orgPersonas}
            conversationStats={conversationStats}
            onPersonaClick={startChat}
          />
        </PageSection>

        <PageSection title={t('landing.northStar.recentCreatedTitle')} className="pb-8">
          <PersonaCardGrid
            personas={userPersonas}
            conversationStats={conversationStats}
            onPersonaClick={startChat}
            trailing={
              <CreatePersonaCard onClick={() => navigate(ROUTES.PERSONA_MANAGEMENT_NEW)} />
            }
          />
        </PageSection>
      </PageScrollArea>
    </div>
  );
}
