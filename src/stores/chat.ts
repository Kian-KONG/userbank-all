import { create } from 'zustand';
import type { ChatMessage, ChatStatus, Message } from '@/types/chat';
import { apiClient } from '@/services/api-client';
import { mockChatClient } from '@/mocks/chat-api';
import { getApiBaseUrl } from '@/constants';

const isMock = import.meta.env.VITE_ENABLE_MOCK === 'true' || (import.meta.env.DEV && !getApiBaseUrl());
const chatClient = isMock ? mockChatClient : apiClient;

let nextId = 1;
function makeId(): string {
  return `msg-${nextId++}`;
}

interface ChatState {
  messages: ChatMessage[];
  status: ChatStatus;
  error: string | null;
  send: (content: string, collectionId?: string) => Promise<void>;
  clearMessages: () => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  status: 'idle',
  error: null,

  send: async (content, collectionId) => {
    const { messages } = get();

    const userMsg: ChatMessage = {
      id: makeId(),
      role: 'user',
      content,
      timestamp: Date.now(),
    };

    set({ messages: [...messages, userMsg], status: 'sending', error: null });

    try {
      const apiMessages: Message[] = [
        ...messages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content },
      ];

      const res = await chatClient.chat({
        messages: apiMessages,
        collection_id: collectionId,
        stream: false,
      });

      const assistantMsg: ChatMessage = {
        id: makeId(),
        role: 'assistant',
        content: res.answer,
        citations: res.citations,
        usage: res.usage,
        timestamp: Date.now(),
      };

      set((s) => ({ messages: [...s.messages, assistantMsg], status: 'idle' }));
    } catch (e) {
      set({
        status: 'error',
        error: e instanceof Error ? e.message : 'Unknown error',
      });
    }
  },

  clearMessages: () => set({ messages: [], status: 'idle', error: null }),
}));
