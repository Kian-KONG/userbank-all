import { useState, useCallback } from 'react';
import type {
  ProductChatMessage,
  ProductChatStatus,
  ProductMessage,
  MediaAttachment,
} from '../types/product';
import { productClient } from '../services/product-client';

let nextId = 1;
function makeId(): string {
  return `pmsg-${nextId++}`;
}

export function useProductChat() {
  const [messages, setMessages] = useState<ProductChatMessage[]>([]);
  const [status, setStatus] = useState<ProductChatStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async (content: string, mediaAttachments?: MediaAttachment[], collectionId?: string) => {
      const userMsg: ProductChatMessage = {
        id: makeId(),
        role: 'user',
        content,
        mediaAttachments,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setStatus('sending');
      setError(null);

      try {
        const apiMessages: ProductMessage[] = [
          ...messages.map((m) => ({ role: m.role, content: m.content })),
          { role: 'user' as const, content },
        ];

        const res = await productClient.chat({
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

        setMessages((prev) => [...prev, assistantMsg]);
        setStatus('idle');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unknown error');
        setStatus('error');
      }
    },
    [messages],
  );

  const uploadMedia = useCallback(async (file: File): Promise<MediaAttachment> => {
    setStatus('uploading');
    setError(null);
    try {
      const res = await productClient.uploadMedia(file);
      const attachment: MediaAttachment = {
        id: res.id,
        type: res.type,
        file,
        previewUrl: res.url,
        name: res.name,
        size: file.size,
      };
      setStatus('idle');
      return attachment;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
      setStatus('error');
      throw e;
    }
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    setStatus('idle');
    setError(null);
  }, []);

  return { messages, status, error, send, uploadMedia, clearMessages };
}
