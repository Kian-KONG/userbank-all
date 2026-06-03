import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useNavigate, useParams } from 'react-router-dom';
import { useChatStore, getLastPersonaId } from '@/stores/chat';
import { usePersonaStore } from '@/stores/persona';
import { useConversationStore } from '@/stores/conversation';
import { ChatContainer } from '@/features/chat/components/ChatContainer';
import { ChatLayout } from '@/features/chat/components/ChatLayout';
import { ChatPersonaPicker } from '@/features/chat/components/ChatPersonaPicker';
import { PersonaPanel } from '@/features/chat/components/PersonaPanel';
import { PersonaPanelPlaceholder } from '@/features/chat/components/PersonaPanelPlaceholder';
import { ConversationList } from '@/features/chat/components/ConversationList';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { ROUTES } from '@/constants';
import { resolveConversationStyle, type InterviewStyle } from '@/lib/interview-style';

export function ChatView() {
  const navigate = useNavigate();
  const { convId } = useParams();
  const [searchParams] = useSearchParams();

  const setSelectedPersona = useChatStore((s) => s.setSelectedPersona);
  const setSelectedPersonaSilent = useChatStore((s) => s.setSelectedPersonaSilent);
  const setInterviewStyle = useChatStore((s) => s.setInterviewStyle);
  const selectedPersonaId = useChatStore((s) => s.selectedPersonaId);
  const interviewStyle = useChatStore((s) => s.interviewStyle);
  const clearMessages = useChatStore((s) => s.clearMessages);
  const { personas, fetchPersonas } = usePersonaStore();
  const { loadConversation, fetchConversations } = useConversationStore();
  const { loadConversation: loadChatMsgs } = useChatStore();
  const loadingConversation = useConversationStore((s) => s.loadingConversation);

  const [initialized, setInitialized] = useState(false);
  const [personaResolved, setPersonaResolved] = useState(false);
  const convLoadedRef = useRef<string | null>(null);

  const activePersona = personas.find((p) => p.id === selectedPersonaId);
  const isValidPersona = (id: string) => personas.some((p) => p.id === id);

  useEffect(() => {
    Promise.all([fetchPersonas(), fetchConversations()]).then(() => setInitialized(true));
  }, [fetchPersonas, fetchConversations]);

  useEffect(() => {
    if (!initialized || personaResolved || convId) return;

    const personaParam = searchParams.get('persona');

    if (personaParam && isValidPersona(personaParam)) {
      setSelectedPersona(personaParam);
      setPersonaResolved(true);
      return;
    }

    const lastId = getLastPersonaId();
    if (lastId && isValidPersona(lastId)) {
      setSelectedPersonaSilent(lastId);
      navigate(`${ROUTES.PERSONA_CHAT}?persona=${lastId}`, { replace: true });
      setPersonaResolved(true);
      return;
    }

    const conversations = useConversationStore.getState().conversations;
    const recent = [...conversations].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    )[0];

    if (recent?.personaId && isValidPersona(recent.personaId)) {
      setSelectedPersonaSilent(recent.personaId);
      navigate(`${ROUTES.PERSONA_CHAT}?persona=${recent.personaId}`, { replace: true });
    }

    setPersonaResolved(true);
  }, [
    initialized,
    personaResolved,
    convId,
    searchParams,
    personas,
    navigate,
    setSelectedPersona,
    setSelectedPersonaSilent,
  ]);

  useEffect(() => {
    if (!initialized || !convId || convLoadedRef.current === convId) return;

    const loadConv = async () => {
      convLoadedRef.current = convId;
      const conv = useConversationStore.getState().conversations.find((c) => c.id === convId);
      if (conv?.personaId) setSelectedPersonaSilent(conv.personaId);
      const msgs = await loadConversation(convId);
      loadChatMsgs(msgs, convId);
      if (conv) {
        setInterviewStyle(resolveConversationStyle(conv.id, conv.styleId));
      }
      if (conv?.personaId) {
        navigate(`${ROUTES.PERSONA_CHAT}/${convId}?persona=${conv.personaId}`, { replace: true });
      }
    };

    loadConv();
  }, [initialized, convId, loadConversation, loadChatMsgs, setSelectedPersonaSilent, navigate]);

  const handleSelectPersona = (id: string, options?: { clearMessages?: boolean }) => {
    if (!isValidPersona(id)) return;
    if (options?.clearMessages !== false) {
      setSelectedPersona(id);
    } else {
      setSelectedPersonaSilent(id);
    }
    navigate(`${ROUTES.PERSONA_CHAT}?persona=${id}`, { replace: true });
  };

  const handleSwitchPersona = (id: string) => {
    handleSelectPersona(id, { clearMessages: true });
  };

  const handleSelectConversation = async (id: string) => {
    const conv = useConversationStore.getState().conversations.find((c) => c.id === id);
    if (conv) {
      setInterviewStyle(resolveConversationStyle(conv.id, conv.styleId));
    }
    if (conv?.personaId) setSelectedPersonaSilent(conv.personaId);
    const msgs = await loadConversation(id);
    loadChatMsgs(msgs, id);
    navigate(
      `${ROUTES.PERSONA_CHAT}/${id}?persona=${conv?.personaId ?? selectedPersonaId}`,
      { replace: true },
    );
  };

  const handleTrackSelect = (personaId: string, style: InterviewStyle) => {
    if (!isValidPersona(personaId)) return;
    setInterviewStyle(style);
    setSelectedPersonaSilent(personaId);
    clearMessages();
    navigate(`${ROUTES.PERSONA_CHAT}?persona=${personaId}`, { replace: true });
  };

  const handleNewConversation = (style: InterviewStyle) => {
    if (!activePersona) return;
    setInterviewStyle(style);
    clearMessages();
    navigate(`${ROUTES.PERSONA_CHAT}?persona=${activePersona.id}`, { replace: true });
  };

  if (!initialized) {
    return (
      <div className="flex items-center justify-center py-16 h-full">
        <LoadingSpinner />
      </div>
    );
  }

  const listPanel = (
    <ConversationList
      selectedPersonaId={selectedPersonaId}
      activeInterviewStyle={interviewStyle}
      onSelect={handleSelectConversation}
      onNew={handleNewConversation}
      onTrackSelect={handleTrackSelect}
      loadingConversation={loadingConversation}
    />
  );

  return (
    <div className="h-full overflow-hidden bg-background">
      <ChatLayout
        listPanel={listPanel}
        mainPanel={
          activePersona ? (
            <ChatContainer personas={personas} onPersonaChange={handleSwitchPersona} />
          ) : (
            <ChatPersonaPicker personas={personas} onSelect={handleSelectPersona} />
          )
        }
        personaPanel={
          activePersona ? (
            <PersonaPanel persona={activePersona} />
          ) : (
            <PersonaPanelPlaceholder />
          )
        }
        toolbar={null}
      />
    </div>
  );
}
