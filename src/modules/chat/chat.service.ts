import { embed } from '../indexing/embedding.client.js';
import { search } from '../indexing/vectorStore.client.js';
import { rerank } from './reranker.client.js';
import { complete } from './llm.client.js';

interface AnswerResult {
  stream: ReadableStream<string>;
  abort: () => void;
}

export async function answer(question: string): Promise<AnswerResult> {
  const [questionVector] = await embed([question]);

  const candidates = await search(questionVector, 10);
  if (candidates.length === 0) {
    const stream = new ReadableStream<string>({
      start(controller) {
        controller.enqueue('I could not find any relevant information to answer your question.');
        controller.close();
      },
    });
    return { stream, abort: () => {} };
  }

  const candidateTexts = candidates.map(c => c.metadata.text);
  const ranked = await rerank(question, candidateTexts, 4);
  const topContexts = ranked.map(r => candidateTexts[r.index]);
  const context = topContexts.join('\n\n');

  const messages = [
    {
      role: 'system' as const,
      content: `You are a helpful assistant. Use the following context to answer the user's question. If the context does not contain enough information, say so.\n\nContext:\n${context}`,
    },
    { role: 'user' as const, content: question },
  ];

  return complete(messages);
}
