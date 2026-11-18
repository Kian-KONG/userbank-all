import type { SharedConversation, SharedConversationMessage } from '@/types/chat';

/**
 * Runtime guard for the public share endpoint: the response is untyped JSON,
 * so validate the minimal shape the share page renders before trusting it.
 */
export function parseSharedConversation(raw: unknown): SharedConversation | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.messages)) return null;
  const messages: SharedConversationMessage[] = [];
  for (const item of record.messages) {
    if (!item || typeof item !== 'object') continue;
    const message = item as Record<string, unknown>;
    if (typeof message.role !== 'string' || typeof message.content !== 'string') continue;
    messages.push({
      role: message.role,
      content: message.content,
      createdAt: typeof message.createdAt === 'string' ? message.createdAt : '',
    });
  }
  return {
    title: typeof record.title === 'string' ? record.title : '',
    personaName: typeof record.personaName === 'string' ? record.personaName : undefined,
    messages,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
  };
}