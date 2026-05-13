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
  conversationId: string | null;
  send: (content: string, collectionId?: string, personaId?: string) => Promise<void>;
  clearMessages: () => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  status: 'idle',
  error: null,
  conversationId: null,

  send: async (content, collectionId, personaId) => {
    const { messages, conversationId } = get();

    const userMsg: ChatMessage = {
      id: makeId(),
      role: 'user',
      content,
      timestamp: Date.now(),
    };

    const assistantId = makeId();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };

    set({ messages: [...messages, userMsg, assistantMsg], status: 'streaming', error: null });

    try {
      const apiMessages: Message[] = [
        ...messages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content },
      ];

      const res = await chatClient.chat(
        {
          messages: apiMessages,
          collection_id: collectionId,
          conversationId: conversationId ?? undefined,
          personaId,
        },
        (chunk: string) => {
          set((s) => ({
            messages: s.messages.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + chunk } : m,
            ),
          }));
        },
      );

      set((s) => ({
        messages: s.messages.map((m) =>
          m.id === assistantId
            ? { ...m, citations: res.citations, usage: res.usage }
            : m,
        ),
        status: 'idle',
        conversationId: res.conversationId ?? conversationId,
      }));
    } catch (e) {
      set({
        status: 'error',
        error: e instanceof Error ? e.message : 'Unknown error',
      });
    }
  },

  clearMessages: () => set({ messages: [], status: 'idle', error: null, conversationId: null }),
}));
