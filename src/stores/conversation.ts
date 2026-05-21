import { create } from 'zustand';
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
      list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      set({ conversations: list, loading: false });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Failed to load conversations', loading: false });
    }
  },

  loadConversation: async (id: string) => {
    set({ loadingConversation: true });
    try {
      const msgs = await apiClient.getConversationMessages(id);
      set({ activeId: id });
      return msgs
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
          timestamp: new Date(m.createdAt).getTime(),
        }));
    } finally {
      set({ loadingConversation: false });
    }
  },

  deleteConversation: async (id: string) => {
    await apiClient.deleteConversation(id);
    set((s) => ({
      conversations: s.conversations.filter((c) => c.id !== id),
      activeId: s.activeId === id ? null : s.activeId,
    }));
    if (useConversationStore.getState().activeId === id) {
      useChatStore.getState().clearMessages();
    }
  },

  setActive: (id: string | null) => {
    set({ activeId: id });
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
