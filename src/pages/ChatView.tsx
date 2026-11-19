import { ErrorMessage } from '@/components/ErrorMessage';
import { ChatContainer } from '@/features/chat/components/ChatContainer';
import { ChatLayout } from '@/features/chat/components/ChatLayout';
import { GroupPanel } from '@/features/chat/components/GroupPanel';
import { PersonaPanel } from '@/features/chat/components/PersonaPanel';
import { PersonaPanelPlaceholder } from '@/features/chat/components/PersonaPanelPlaceholder';
import { SourcePreviewPanel } from '@/features/chat/components/SourcePreviewPanel';
import { ConversationList } from '@/features/chat/components/ConversationList';
import { useChatSessionController } from '@/features/chat/hooks/useChatSessionController';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectSourcePreview } from '@/features/chat/model/chat-selectors';
import { closeSourcePreview, selectSourcePreview as setSourceActiveKey } from '@/features/chat/model/chat-slice';
import { LoadingSpinner } from '@/components/LoadingSpinner';

export function ChatView() {
  const dispatch = useAppDispatch();
  const sourcePreview = useAppSelector(selectSourcePreview);
  const {
    personas,
    conversations,
    selectedPersonaIds,
    interviewStyle,
    activePersona,
    activePersonas,
    activeConversationId,
    loadingConversation,
    isInitializing,
    error,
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

  const isGroupMode = activePersonas.length > 1;

  const listPanel = (
    <ConversationList
      personas={personas}
      conversations={conversations}
      error={error}
      selectedPersonaIds={selectedPersonaIds}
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
          <ChatContainer
            personas={personas}
            conversations={conversations}
            activeConversationId={activeConversationId}
            loadingConversation={loadingConversation}
          />
        }
        personaPanel={
          sourcePreview ? (
            <SourcePreviewPanel
              citations={sourcePreview.citations}
              activeKey={sourcePreview.activeKey}
              evidence={sourcePreview.evidence}
              onSelect={(key) => dispatch(setSourceActiveKey(key))}
              onClose={() => dispatch(closeSourcePreview())}
            />
          ) : isGroupMode ? (
            <GroupPanel personas={activePersonas} activeConversationId={activeConversationId} />
          ) : activePersona ? (
            <PersonaPanel persona={activePersona} activeConversationId={activeConversationId} />
          ) : (
            <PersonaPanelPlaceholder />
          )
        }
        toolbar={null}
      />
    </div>
  );
}
