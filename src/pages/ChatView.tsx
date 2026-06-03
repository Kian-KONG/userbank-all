import { ErrorMessage } from '@/components/ErrorMessage';
import { ChatContainer } from '@/features/chat/components/ChatContainer';
import { ChatLayout } from '@/features/chat/components/ChatLayout';
import { ChatPersonaPicker } from '@/features/chat/components/ChatPersonaPicker';
import { PersonaPanel } from '@/features/chat/components/PersonaPanel';
import { PersonaPanelPlaceholder } from '@/features/chat/components/PersonaPanelPlaceholder';
import { ConversationList } from '@/features/chat/components/ConversationList';
import { useChatSessionController } from '@/features/chat/hooks/useChatSessionController';
import { LoadingSpinner } from '@/components/LoadingSpinner';

export function ChatView() {
  const {
    personas,
    conversations,
    selectedPersonaId,
    interviewStyle,
    activePersona,
    activeConversationId,
    loadingConversation,
    isInitializing,
    error,
    handleSelectPersona,
    handleSelectConversation,
    handleDeleteConversation,
    handleTrackSelect,
    handleNewConversation,
  } = useChatSessionController();

  if (isInitializing) {
    return (
      <div className="flex items-center justify-center py-16 h-full">
        <LoadingSpinner />
      </div>
    );
  }

  if (error && personas.length === 0) {
    return <ErrorMessage message={error} />;
  }

  const listPanel = (
    <ConversationList
      personas={personas}
      conversations={conversations}
      error={error}
      selectedPersonaId={selectedPersonaId}
      activeInterviewStyle={interviewStyle}
      activeConversationId={activeConversationId}
      onSelect={handleSelectConversation}
      onDelete={handleDeleteConversation}
      onNew={handleNewConversation}
      onTrackSelect={handleTrackSelect}
      loadingConversation={loadingConversation}
    />
  );

  return (
    <div className="h-full overflow-hidden">
      <ChatLayout
        listPanel={listPanel}
        mainPanel={
          activePersona ? (
            <ChatContainer
              personas={personas}
              conversations={conversations}
              activeConversationId={activeConversationId}
              loadingConversation={loadingConversation}
            />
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
