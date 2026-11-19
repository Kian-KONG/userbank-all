import { useMemo } from 'react';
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
export const selectHasChatMessages = (root: RootState) => root.chat.messages.length > 0;
export const selectSourcePreview = (root: RootState) => root.chat.sourcePreview;

function lastTrimmedContent(
  messages: RootState['chat']['messages'],
  roles: Array<'user' | 'assistant'>,
): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (roles.includes(message.role) && message.content.trim()) {
      return message.content.trim();
    }
  }
  return '';
}

/**
 * Sidebar previews read settled content only: while streaming they stay
 * constant so the conversation list does not re-render on every chunk.
 */
export const selectSettledAssistantPreview = (root: RootState): string => {
  if (root.chat.status === 'streaming') return '';
  return lastTrimmedContent(root.chat.messages, ['assistant']);
};

export const selectSettledDraftPreview = (root: RootState): string => {
  if (root.chat.status === 'streaming') return '';
  return lastTrimmedContent(root.chat.messages, ['assistant', 'user']);
};

export function usePrimaryPersonaId(): string {
  return useAppSelector(selectPrimaryPersonaId);
}

function makeSelectMessagePresentation(messageId: string, isStreamingMessage: boolean) {
  return createSelector(
    [
      (state: RootState) => state.chat.messages.find((item) => item.id === messageId),
      (state: RootState) => state.chat.messageUi[messageId],
      (state: RootState) => state.chat.streamDurations[messageId],
    ],
    (message, ui, streamDuration) => {
      if (!message) return null;
      return buildMessagePresentation({
        message,
        isStreamingMessage,
        ui,
        streamDuration,
      });
    },
  );
}

export function useMessagePresentation(messageId: string, isStreamingMessage: boolean) {
  const selector = useMemo(
    () => makeSelectMessagePresentation(messageId, isStreamingMessage),
    [messageId, isStreamingMessage],
  );
  return useAppSelector(selector);
}
