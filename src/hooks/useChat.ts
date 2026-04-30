import { useState, useCallback } from 'react';
import type { ChatMessage, ChatStatus, Message } from '../types/chat';
import { apiClient } from '../services/api-client';

let nextId = 1;
function makeId(): string {
  return `msg-${nextId++}`;
}

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<ChatStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async (content: string, collectionId?: string) => {
      const userMsg: ChatMessage = {
        id: makeId(),
        role: 'user',
        content,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setStatus('sending');
      setError(null);

      try {
        const apiMessages: Message[] = [
          ...messages.map((m) => ({ role: m.role, content: m.content })),
          { role: 'user' as const, content },
        ];

        const res = await apiClient.chat({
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

        setMessages((prev) => [...prev, assistantMsg]);
        setStatus('idle');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unknown error');
        setStatus('error');
      }
    },
    [messages],
  );

  const clearMessages = useCallback(() => {
    setMessages([]);
    setStatus('idle');
    setError(null);
  }, []);

  return { messages, status, error, send, clearMessages };
}
