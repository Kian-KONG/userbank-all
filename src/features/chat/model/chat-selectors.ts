import { createSelector } from '@reduxjs/toolkit';
import { useAppSelector } from '@/app/hooks';
import type { RootState } from '@/app/store';
import { buildMessagePresentation } from './chat-message-ui';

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
export const selectMessageUi = (root: RootState) => root.chat.messageUi;
export const selectStreamDurations = (root: RootState) => root.chat.streamDurations;

export function usePrimaryPersonaId(): string {
  return useAppSelector(selectPrimaryPersonaId);
}

const selectMessagePresentationInput = createSelector(
  [
    selectChatMessages,
    selectMessageUi,
    selectStreamDurations,
    (_state: RootState, messageId: string) => messageId,
    (_state: RootState, _messageId: string, isStreamingMessage: boolean) => isStreamingMessage,
  ],
  (messages, messageUi, streamDurations, messageId, isStreamingMessage) => {
    const message = messages.find((item) => item.id === messageId);
    if (!message) return null;
    return buildMessagePresentation({
      message,
      isStreamingMessage,
      ui: messageUi[messageId],
      streamDuration: streamDurations[messageId],
    });
  },
);

export function useMessagePresentation(messageId: string, isStreamingMessage: boolean) {
  return useAppSelector((state) => selectMessagePresentationInput(state, messageId, isStreamingMessage));
}
