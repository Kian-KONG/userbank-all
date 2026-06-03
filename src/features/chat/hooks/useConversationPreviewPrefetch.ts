import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  fetchConversationMessages,
  patchConversationSummary,
} from '@/features/chat/hooks/useConversationQueries';
import { resolveConversationStyle, type InterviewStyle } from '@/lib/interview-style';
import type { Conversation } from '@/types/chat';

function trackKey(personaId: string, style: InterviewStyle): string {
  return `${personaId}:${style}`;
}

export function useConversationPreviewPrefetch(
  conversations: Conversation[],
  expandedTracks: Set<string>,
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (expandedTracks.size === 0) return;

    let cancelled = false;

    const prefetchAnswerPreviews = async () => {
      const missing = conversations.filter((conversation) => {
        if (!conversation.personaId || conversation.lastAssistantMessage?.trim()) return false;
        const style = resolveConversationStyle(conversation.id, conversation.styleId);
        return expandedTracks.has(trackKey(conversation.personaId, style));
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
  }, [conversations, expandedTracks, queryClient]);
}