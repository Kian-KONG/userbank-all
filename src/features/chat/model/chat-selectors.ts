import { useAppSelector } from '@/app/hooks';
import type { RootState } from '@/app/store';

export const selectChat = (root: RootState) => root.chat;
export const selectChatMessages = (root: RootState) => root.chat.messages;
export const selectChatStatus = (root: RootState) => root.chat.status;
export const selectChatError = (root: RootState) => root.chat.error;
export const selectConversationId = (root: RootState) => root.chat.conversationId;
export const selectConversationTitle = (root: RootState) => root.chat.conversationTitle;
export const selectDraftConversation = (root: RootState) => root.chat.draftConversation;
export const selectSelectedPersonaIds = (root: RootState) => root.chat.selectedPersonaIds;
export const selectStreamingMessageIds = (root: RootState) => root.chat.streamingMessageIds;
export const selectInterviewStyle = (root: RootState) => root.chat.interviewStyle;
export const selectPrimaryPersonaId = (root: RootState) => root.chat.selectedPersonaIds[0] ?? '';

export function usePrimaryPersonaId(): string {
  return useAppSelector(selectPrimaryPersonaId);
}
