import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  fetchConversationMessages,
  patchConversationSummary,
} from '@/features/chat/hooks/useConversationQueries';
import { conversationTrackKey } from '@/lib/interview-style';
import type { Conversation } from '@/types/chat';

export function useConversationPreviewPrefetch(
  conversations: Conversation[],
  expandedTrackKey: string | null,
  getSegment?: (personaId: string) => string | undefined,
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!expandedTrackKey) return;

    let cancelled = false;

    const prefetchAnswerPreviews = async () => {
      const missing = conversations.filter((conversation) => {
        if (conversation.lastAssistantMessage?.trim()) return false;
        const trackKey = conversationTrackKey(conversation, getSegment);
        if (!trackKey) return false;
        return expandedTrackKey === trackKey;
      });

      for (const conversation of missing) {
        if (cancelled) return;

        try {
          const messages = await fetchConversationMessages(queryClient, conversation.id);
          const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
          const content = lastAssistant?.content.trim();

          if (content) {
            patchConversationSummary(queryClient, conversation.id, { lastAssistantMessage: content });
          }
        } catch {
          // Ignore preview fetch failures and keep the list usable.
        }
      }
    };

    void prefetchAnswerPreviews();

    return () => {
      cancelled = true;
    };
  }, [conversations, expandedTrackKey, getSegment, queryClient]);
}