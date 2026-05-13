import type { ChatRequest, ChatResponse } from '@/types/chat';
import { MOCK_DELAYS } from './data';

function delay(ms: number = MOCK_DELAYS.CHAT): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export const mockChatClient = {
  async chat(body: ChatRequest, onChunk?: (chunk: string) => void, _signal?: AbortSignal): Promise<ChatResponse> {
    const lastMsg = body.messages[body.messages.length - 1];
    const answer = `Thanks for your message: "${lastMsg.content.slice(0, 80)}${lastMsg.content.length > 80 ? '...' : ''}"\n\nThis is a mock chat response. The real backend will provide intelligent answers with citations.`;

    if (onChunk) {
      // Simulate streaming word by word
      const words = answer.split(/(\s+)/);
      for (const word of words) {
        await delay(30);
        onChunk(word);
      }
    } else {
      await delay();
    }

    return {
      answer,
      citations: [
        { id: 'c1', title: 'Sample Document', url: 'https://example.com/doc', snippet: 'Relevant section of the document...' },
        { id: 'c2', title: 'Reference Guide', url: 'https://example.com/ref', snippet: 'Another relevant passage...' },
      ],
      usage: {
        prompt_tokens: 150,
        completion_tokens: 60,
        total_tokens: 210,
      },
      conversationId: `mock-conv-${Date.now()}`,
    };
  },
};
