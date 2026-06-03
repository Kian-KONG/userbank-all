import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/persona';
import { useConversationStore } from '@/stores/conversation';
import { ChatContainer } from '@/features/chat/components/ChatContainer';
import { ChatLayout } from '@/features/chat/components/ChatLayout';
import { PersonaPanel } from '@/features/chat/components/PersonaPanel';
import { PersonaPool } from '@/pages/PersonaPool';
import { ConversationList } from '@/features/chat/components/ConversationList';
import { LoadingSpinner } from '@/components/LoadingSpinner';

export function ChatView() {
  const navigate = useNavigate();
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

  if (!initialized) {
    return (
      <div className="flex items-center justify-center py-16 h-full">
        <LoadingSpinner />
      </div>
    );
  }

  if (!activePersona) {
    return <PersonaPool />;
  }

  const handleSelectConversation = async (id: string) => {
    const conv = useConversationStore.getState().conversations.find((c) => c.id === id);
    if (conv?.personaId) setSelectedPersonaSilent(conv.personaId);
    const msgs = await loadConversation(id);
    loadChatMsgs(msgs, id);
  };

  const handleNewConversation = (style: 'interview_b2b' | 'interview_b2c') => {
    setInterviewStyle(style);
    clearMessages();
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
            onClick={() => navigate(-1)}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            ←
          </button>
        }
      />
    </div>
  );
}
