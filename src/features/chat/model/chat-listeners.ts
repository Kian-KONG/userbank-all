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
