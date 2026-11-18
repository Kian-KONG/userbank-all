import { completeJson } from './llm.client.js';
import type { LLMMessage } from './types.js';

export async function generateConversationTitle(
  userMessage: string,
  assistantResponse: string,
  options?: { model?: string; apiUrl?: string; apiKey?: string },
): Promise<string> {
  const messages: LLMMessage[] = [
    {
      role: 'system',
      content:
        'Generate a short, descriptive title (max 8 words) for this chat conversation. '
        + 'Return only the title text without quotes or trailing punctuation.',
    },
    {
      role: 'user',
      content: `User: ${userMessage.slice(0, 500)}\n\nAssistant: ${assistantResponse.slice(0, 500)}`,
    },
  ];

  try {
    const data = await completeJson(messages, {
      temperature: 0.3,
      maxTokens: 50,
      model: options?.model,
      apiUrl: options?.apiUrl,
      apiKey: options?.apiKey,
    });
    const title = data.choices?.[0]?.message?.content?.trim();
    if (title) return title.slice(0, 80);
  } catch (err) {
    console.warn('Title generation failed:', err);
  }

  const fallback = userMessage.trim().slice(0, 80);
  return fallback || 'New conversation';
}
