import { create } from 'zustand';
import type {
  ProductChatMessage,
  ProductChatStatus,
  ProductMessage,
  MediaAttachment,
} from '@/types/product';
import { productClient, realProductClient } from '@/services/product-client';
import { getApiBaseUrl } from '@/constants';

const isMock = import.meta.env.VITE_ENABLE_MOCK === 'true' || (import.meta.env.DEV && !getApiBaseUrl());
const client = isMock ? productClient : realProductClient;

let nextId = 1;
function makeId(): string {
  return `pmsg-${nextId++}`;
}

interface ProductChatState {
  messages: ProductChatMessage[];
  status: ProductChatStatus;
  error: string | null;
  send: (content: string, mediaAttachments?: MediaAttachment[], collectionId?: string) => Promise<void>;
  uploadMedia: (file: File) => Promise<MediaAttachment>;
  clearMessages: () => void;
}

export const useProductChatStore = create<ProductChatState>((set, get) => ({
  messages: [],
  status: 'idle',
  error: null,

  send: async (content, mediaAttachments, collectionId) => {
    const { messages } = get();

    const userMsg: ProductChatMessage = {
      id: makeId(),
      role: 'user',
      content,
      mediaAttachments,
      timestamp: Date.now(),
    };

    set({ messages: [...messages, userMsg], status: 'sending', error: null });

    try {
      const apiMessages: ProductMessage[] = [
        ...messages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content },
      ];

      const res = await client.chat({
        messages: apiMessages,
        collection_id: collectionId,
        media_ids: mediaAttachments?.map((m) => m.id),
      });

      const assistantMsg: ProductChatMessage = {
        id: makeId(),
        role: 'assistant',
        content: res.answer,
        citations: res.citations,
        usage: res.usage,
        timestamp: Date.now(),
      };

      set((s) => ({ messages: [...s.messages, assistantMsg], status: 'idle' }));
    } catch (e) {
      set({ status: 'error', error: e instanceof Error ? e.message : 'Unknown error' });
    }
  },

  uploadMedia: async (file) => {
    set({ status: 'uploading', error: null });
    try {
      const res = await client.uploadMedia(file);
      set({ status: 'idle' });
      return {
        id: res.id,
        type: res.type,
        file,
        previewUrl: res.url,
        name: res.name,
        size: file.size,
      };
    } catch (e) {
      set({ status: 'error', error: e instanceof Error ? e.message : 'Upload failed' });
      throw e;
    }
  },

  clearMessages: () => set({ messages: [], status: 'idle', error: null }),
}));
