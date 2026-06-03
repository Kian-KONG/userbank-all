import { create } from 'zustand';
import { getErrorMessage, normalizeError } from '@/lib/errors';
import type { Conversation, ChatMessage } from '@/types/chat';
import { apiClient } from '@/services/api-client';
import { useChatStore } from './chat';

interface ConversationState {
  conversations: Conversation[];
  loading: boolean;
  error: string | null;
  activeId: string | null;
  loadingConversation: boolean;
  fetchConversations: () => Promise<void>;
  loadConversation: (id: string) => Promise<ChatMessage[]>;
  deleteConversation: (id: string) => Promise<void>;
  setActive: (id: string | null) => void;
  patchConversation: (id: string, patch: Partial<Conversation>) => void;
}

export const useConversationStore = create<ConversationState>((set) => ({
  conversations: [],
  loading: false,
  error: null,
  activeId: null,
  loadingConversation: false,

  fetchConversations: async () => {
    set({ loading: true, error: null });
    try {
      const list = await apiClient.listConversations();
      set({ conversations: list, loading: false });
    } catch (e) {
      set({ error: getErrorMessage(e, 'Failed to load conversations.'), loading: false });
    }
  },

  loadConversation: async (id: string) => {
    set({ loadingConversation: true, error: null });
    try {
      const msgs = await apiClient.getConversationMessages(id);
      const chatMessages = msgs
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
          citations: m.citations ?? undefined,
          timestamp: new Date(m.createdAt).getTime(),
        }));
      const lastAssistant = [...chatMessages].reverse().find((m) => m.role === 'assistant');
      const lastAssistantMessage = lastAssistant?.content.trim();
      set((s) => ({
        activeId: id,
        conversations: s.conversations.map((c) =>
          c.id === id && lastAssistantMessage
            ? { ...c, lastAssistantMessage }
            : c,
        ),
      }));
      return chatMessages;
    } catch (e) {
      const error = normalizeError(e, 'Failed to load the conversation.');
      set({ error: error.message });
      throw error;
    } finally {
      set({ loadingConversation: false });
    }
  },

  deleteConversation: async (id: string) => {
    set({ error: null });
    try {
      await apiClient.deleteConversation(id);
      const wasActive = useConversationStore.getState().activeId === id;
      set((s) => ({
        conversations: s.conversations.filter((c) => c.id !== id),
        activeId: s.activeId === id ? null : s.activeId,
      }));
      if (wasActive) {
        useChatStore.getState().clearMessages();
      }
    } catch (e) {
      set({ error: getErrorMessage(e, 'Failed to delete the conversation.') });
    }
  },

  setActive: (id: string | null) => {
    set({ activeId: id });
  },

  patchConversation: (id, patch) => {
    set((s) => ({
      conversations: s.conversations.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  },
}));

let lastConversationId: string | null = null;

useChatStore.subscribe((state) => {
  const newId = state.conversationId;
  if (newId === lastConversationId) return;

  if (newId && newId !== lastConversationId) {
    lastConversationId = newId;
    setTimeout(() => useConversationStore.getState().fetchConversations(), 0);
  }

  if (newId === null && lastConversationId !== null) {
    lastConversationId = null;
    useConversationStore.getState().setActive(null);
  }
});
