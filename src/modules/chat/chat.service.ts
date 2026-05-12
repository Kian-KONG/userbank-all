import { embed } from '../indexing/embedding.client.js';
import { search } from '../indexing/vectorStore.client.js';
import { rerank } from './reranker.client.js';
import { complete } from './llm.client.js';
import type { ChatMessage, LLMStreamResult, TextContent } from './types.js';

export async function answer(messages: ChatMessage[]): Promise<LLMStreamResult> {
  const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
  const question = typeof lastUserMsg?.content === 'string'
    ? lastUserMsg.content
    : (lastUserMsg?.content as TextContent[])?.find((c: any) => c.type === 'text')?.text ?? '';

  if (!question.trim()) {
    return {
      stream: new ReadableStream<string>({
        start(controller) { controller.enqueue('Please ask a question.'); controller.close(); },
      }),
      abort: () => {},
    };
  }

  const [questionVector] = await embed([question]);

  const candidates = await search(questionVector, 10);
  if (candidates.length === 0) {
    return complete(messages);
  }

  const candidateTexts = candidates.map(c => c.metadata.text);
  const ranked = await rerank(question, candidateTexts, 4);
  const topContexts = ranked.map(r => candidateTexts[r.index]);
  const context = topContexts.join('\n\n');

  const systemMsg: ChatMessage = {
    role: 'system',
    content: `You are a helpful assistant. Use the following context to answer the user's question. If the context does not contain enough information, say so.\n\nContext:\n${context}`,
  };

  return complete([systemMsg, ...messages]);
}
