import { embed } from '../indexing/embedding.client.js';
import { search } from '../indexing/vectorStore.client.js';
import { rerank } from './reranker.client.js';
import { complete } from './llm.client.js';

export async function* answer(question: string): AsyncGenerator<string> {
  const [questionVector] = await embed([question]);

  const candidates = await search(questionVector, 10);
  if (candidates.length === 0) {
    yield 'I could not find any relevant information to answer your question.';
    return;
  }

  const candidateTexts = candidates.map(c => c.metadata.text);

  const ranked = await rerank(question, candidateTexts, 4);

  const topContexts = ranked.map(r => candidateTexts[r.index]);
  const context = topContexts.join('\n\n');

  const systemPrompt = `You are a helpful assistant. Use the following context to answer the user's question. If the context does not contain enough information, say so.

Context:
${context}`;

  const messages = [
    { role: 'system' as const, content: systemPrompt },
    { role: 'user' as const, content: question },
  ];

  for await (const chunk of complete(messages)) {
    yield chunk;
  }
}
