import { conversationPersonaIds } from '@/lib/interview-style';
import type { Conversation } from '@/types/chat';

export function formatConversationDate(iso: string): string {
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function isSinglePersonaConversation(conv: Conversation, personaId: string): boolean {
  const ids = conversationPersonaIds(conv);
  return conv.mode !== 'group' && ids.length === 1 && ids[0] === personaId;
}

export function getSinglePersonaConversations(
  conversations: Conversation[],
  personaId: string,
): Conversation[] {
  return conversations.filter((conv) => isSinglePersonaConversation(conv, personaId));
}

export function summarizePersonaConversations(
  conversations: Conversation[],
  personaId: string,
): { count: number; lastUpdatedAt: string | null } {
  const single = getSinglePersonaConversations(conversations, personaId);
  if (single.length === 0) {
    return { count: 0, lastUpdatedAt: null };
  }

  const lastUpdatedAt = single.reduce((latest, conv) => {
    return new Date(conv.updatedAt).getTime() > new Date(latest).getTime()
      ? conv.updatedAt
      : latest;
  }, single[0].updatedAt);

  return { count: single.length, lastUpdatedAt };
}

export function summarizeAllPersonaConversations(
  conversations: Conversation[],
  personaIds: string[],
): Map<string, { count: number; lastUpdatedAt: string | null }> {
  const map = new Map<string, { count: number; lastUpdatedAt: string | null }>();
  for (const personaId of personaIds) {
    map.set(personaId, summarizePersonaConversations(conversations, personaId));
  }
  return map;
}
