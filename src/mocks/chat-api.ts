import type { ChatRequest, ChatResponse } from '@/types/chat';
import { MOCK_DELAYS } from './data';

function delay(ms: number = MOCK_DELAYS.CHAT): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export const mockChatClient = {
  async chat(body: ChatRequest): Promise<ChatResponse> {
    await delay();

    const lastMsg = body.messages[body.messages.length - 1];

    return {
      answer: `Thanks for your message: "${lastMsg.content.slice(0, 80)}${lastMsg.content.length > 80 ? '...' : ''}"\n\nThis is a mock chat response. The real backend will provide intelligent answers with citations.`,
      citations: [],
      usage: {
        prompt_tokens: 50,
        completion_tokens: 30,
        total_tokens: 80,
      },
    };
  },
};
