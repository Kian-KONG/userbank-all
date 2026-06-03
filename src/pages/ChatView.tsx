import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate, useParams } from 'react-router-dom';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/persona';
import { useConversationStore } from '@/stores/conversation';
import { ChatContainer } from '@/features/chat/components/ChatContainer';
import { ChatLayout } from '@/features/chat/components/ChatLayout';
import { PersonaPanel } from '@/features/chat/components/PersonaPanel';
import { ConversationList } from '@/features/chat/components/ConversationList';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ROUTES } from '@/constants';

export function ChatView() {
  const navigate = useNavigate();
  const { convId } = useParams();
  const [searchParams] = useSearchParams();

  const setSelectedPersona = useChatStore((s) => s.setSelectedPersona);
  const setSelectedPersonaSilent = useChatStore((s) => s.setSelectedPersonaSilent);
  const setInterviewStyle = useChatStore((s) => s.setInterviewStyle);
  const selectedPersonaId = useChatStore((s) => s.selectedPersonaId);
  const clearMessages = useChatStore((s) => s.clearMessages);
  const { personas, fetchPersonas } = usePersonaStore();
  const { loadConversation } = useConversationStore();
  const { loadConversation: loadChatMsgs } = useChatStore();
  const loadingConversation = useConversationStore((s) => s.loadingConversation);

  const [initialized, setInitialized] = useState(false);

  const activePersona = personas.find((p) => p.id === selectedPersonaId);

  useEffect(() => {
    fetchPersonas().then(() => setInitialized(true));
  }, [fetchPersonas]);

  useEffect(() => {
    const personaParam = searchParams.get('persona');
    if (personaParam) {
      setSelectedPersona(personaParam);
    }
  }, [searchParams, setSelectedPersona]);

  useEffect(() => {
    if (!initialized) return;
    if (!selectedPersonaId && !searchParams.get('persona')) {
      navigate(ROUTES.PERSONA_POOL, { replace: true });
    }
  }, [initialized, selectedPersonaId, searchParams, navigate]);

  useEffect(() => {
    if (!initialized || !convId) return;

    const loadConv = async () => {
      const conv = useConversationStore.getState().conversations.find((c) => c.id === convId);
      if (conv?.personaId) setSelectedPersonaSilent(conv.personaId);
      const msgs = await loadConversation(convId);
      loadChatMsgs(msgs, convId);
    };

    loadConv();
  }, [initialized, convId, loadConversation, loadChatMsgs, setSelectedPersonaSilent]);

  if (!initialized) {
    return (
      <div className="flex items-center justify-center py-16 h-full">
        <LoadingSpinner />
      </div>
    );
  }

  if (!activePersona) {
    return (
      <div className="flex items-center justify-center py-16 h-full">
        <LoadingSpinner />
      </div>
    );
  }

  const handleSelectConversation = async (id: string) => {
    const conv = useConversationStore.getState().conversations.find((c) => c.id === id);
    if (conv?.personaId) setSelectedPersonaSilent(conv.personaId);
    const msgs = await loadConversation(id);
    loadChatMsgs(msgs, id);
    navigate(`${ROUTES.PERSONA_CHAT}/${id}?persona=${conv?.personaId ?? activePersona.id}`, {
      replace: true,
    });
  };

  const handleNewConversation = (style: 'interview_b2b' | 'interview_b2c') => {
    setInterviewStyle(style);
    clearMessages();
    navigate(`${ROUTES.PERSONA_CHAT}?persona=${activePersona.id}`, { replace: true });
  };

  return (
    <div className="h-full overflow-hidden bg-background">
      <ChatLayout
        listPanel={
          <ConversationList
            selectedPersonaId={activePersona.id}
            onSelect={handleSelectConversation}
            onNew={handleNewConversation}
            loadingConversation={loadingConversation}
          />
        }
        mainPanel={<ChatContainer />}
        personaPanel={<PersonaPanel persona={activePersona} />}
        toolbar={
          <button
            onClick={() => navigate(ROUTES.PERSONA_POOL)}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ←
          </button>
        }
      />
    </div>
  );
}
