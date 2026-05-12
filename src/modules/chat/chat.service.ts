import { embed } from '../indexing/embedding.client.js';
import { search } from '../indexing/vectorStore.client.js';
import { rerank } from './reranker.client.js';
import { complete } from './llm.client.js';
import { buildContext, shouldTriggerRAG, saveMessage } from './context.js';
import { getCachedEmbedding, setCachedEmbedding, getCachedRAGResults, setCachedRAGResults } from './cache.js';
import { retrieveMemories, extractMemories, formatMemoriesForContext } from './memory.js';
import { createHash } from 'node:crypto';
import type { ChatMessage, LLMStreamResult, TextContent } from './types.js';

export interface ChatOptions {
  conversationId: string;
  newMessages: ChatMessage[];
  personaSystemPrompt?: string;
}

function extractQuestion(messages: ChatMessage[]): string {
  const lastUser = [...messages].reverse().find(m => m.role === 'user');
  if (!lastUser) return '';
  if (typeof lastUser.content === 'string') return lastUser.content;
  return (lastUser.content as TextContent[])?.find(c => c.type === 'text')?.text ?? '';
}

function hashQuestion(q: string): string {
  return createHash('sha256').update(q).digest('hex').slice(0, 16);
}

export async function answer(options: ChatOptions): Promise<LLMStreamResult> {
  const { conversationId, newMessages, personaSystemPrompt } = options;
  const question = extractQuestion(newMessages);

  if (!question.trim()) {
    return {
      stream: new ReadableStream<string>({
        start(controller) { controller.enqueue('Please ask a question.'); controller.close(); },
      }),
      abort: () => {},
    };
  }

  // 1. Save incoming user messages
  for (const msg of newMessages) {
    if (msg.role === 'user') {
      await saveMessage(conversationId, 'user', typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content));
    }
  }

  // 2. Embed question (with cache)
  let questionVector: number[];
  const cachedEmb = await getCachedEmbedding(question);
  if (cachedEmb) {
    questionVector = cachedEmb;
  } else {
    [questionVector] = await embed([question]);
    await setCachedEmbedding(question, questionVector);
  }

  // 3. Retrieve long-term memories (user profile, preferences, key facts)
  const relevantMemories = await retrieveMemories(questionVector, 5);
  const memoryContext = formatMemoriesForContext(relevantMemories);

  // 4. RAG retrieval from knowledge base (with cache + smart trigger)
  let ragContext: string | undefined;
  const qHash = hashQuestion(question);
  const cachedRAG = await getCachedRAGResults(qHash);

  if (cachedRAG) {
    ragContext = cachedRAG.join('\n\n');
  } else if (shouldTriggerRAG(questionVector)) {
    const candidates = await search(questionVector, 10);
    if (candidates.length > 0) {
      const candidateTexts = candidates.map(c => c.metadata.text);
      const ranked = await rerank(question, candidateTexts, 4);
      const topContexts = ranked.map(r => candidateTexts[r.index]);
      ragContext = topContexts.join('\n\n');
      await setCachedRAGResults(qHash, topContexts);
    }
  }

  // 5. Build context: [memories + RAG + persona + full conversation history]
  const { messages: contextMessages } = await buildContext(conversationId, newMessages, ragContext);

  // Prepend memories as system prompt (after RAG, before persona)
  if (memoryContext) {
    contextMessages.unshift({
      role: 'system',
      content: `[Long-term user memory — use when relevant]\n${memoryContext}`,
    });
  }

  if (personaSystemPrompt) {
    contextMessages.unshift({ role: 'system', content: personaSystemPrompt });
  }

  // 6. LLM call
  const result = complete(contextMessages);

  // 7. Wrap stream: persist assistant response + extract memories asynchronously
  return wrapStreamWithMemory(result, conversationId, question);
}

function wrapStreamWithMemory(
  llmResult: LLMStreamResult,
  conversationId: string,
  userQuestion: string,
): LLMStreamResult {
  let fullResponse = '';
  const originalStream = llmResult.stream;

  const persistentStream = new ReadableStream<string>({
    async start(controller) {
      const reader = originalStream.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            if (fullResponse) {
              await saveMessage(conversationId, 'assistant', fullResponse);
              // Fire-and-forget memory extraction (don't block the stream)
              extractMemories(conversationId, userQuestion, fullResponse).catch(() => {});
            }
            controller.close();
            break;
          }
          fullResponse += value;
          controller.enqueue(value);
        }
      } catch (err) {
        controller.error(err);
      }
    },
    cancel() {
      originalStream.cancel();
    },
  });

  return { stream: persistentStream, abort: llmResult.abort };
}
