import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import { persistLastPersona } from './last-persona';
import { cancelActiveStream } from './chat-runtime';
import {
  chatReset,
  clearMessages,
  loadConversation,
  setSelectedPersonaIds,
  setSelectedPersonaIdsSilent,
  setSelectedPersonaSilent,
  startDraftConversation,
  type ChatState,
} from './chat-slice';

type ChatRoot = { chat: ChatState };

export const chatListener = createListenerMiddleware();

chatListener.startListening({
  matcher: isAnyOf(
    chatReset,
    clearMessages,
    setSelectedPersonaIds,
    startDraftConversation,
    loadConversation,
  ),
  effect: () => {
    cancelActiveStream();
  },
});

chatListener.startListening({
  matcher: isAnyOf(
    setSelectedPersonaIds,
    setSelectedPersonaIdsSilent,
    setSelectedPersonaSilent,
    startDraftConversation,
  ),
  effect: (_action, listenerApi) => {
    persistLastPersona((listenerApi.getState() as ChatRoot).chat.selectedPersonaIds);
  },
});

// Org switches dispatch auth/apiTokenHydrateSucceeded with the new org id.
// chatReset already cancels the stream, but cancel explicitly here too so the
// abort does not depend on that dispatch ordering.
chatListener.startListening({
  predicate: (action, currentState, previousState) => {
    if (action.type !== 'auth/apiTokenHydrateSucceeded') return false;
    const next = (currentState as { auth: { organizationId: string | null } }).auth.organizationId;
    const prev = (previousState as { auth: { organizationId: string | null } }).auth.organizationId;
    return next !== prev;
  },
  effect: () => {
    cancelActiveStream();
  },
});
