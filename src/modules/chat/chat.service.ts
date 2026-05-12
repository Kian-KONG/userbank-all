import { embed } from '../indexing/embedding.client.js';
import { search, getDocumentChunks } from '../indexing/vectorStore.client.js';
import { rerank } from './reranker.client.js';
import { complete } from './llm.client.js';
import { buildContext, shouldTriggerRAG, saveMessage } from './context.js';
import { getCachedEmbedding, setCachedEmbedding, getCachedRAGResults, setCachedRAGResults } from './cache.js';
import { retrieveMemories, extractMemories, formatMemoriesForContext } from './memory.js';
import { buildStructuredContext, formatRAGSection, formatNativeRAGSection, formatMemorySection, formatConversationSection } from './context-builder.js';
import { createHash } from 'node:crypto';
import type { ChatMessage, LLMStreamResult, TextContent } from './types.js';

export interface ChatOptions {
  conversationId: string;
  newMessages: ChatMessage[];
  personaSystemPrompt?: string;
  ragMode?: 'retrieval' | 'native';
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
  const { conversationId, newMessages, personaSystemPrompt, ragMode = 'retrieval' } = options;
  const question = extractQuestion(newMessages);

  if (!question.trim()) {
    return {
      stream: new ReadableStream<string>({
        start(controller) { controller.enqueue('Please ask a question.'); controller.close(); },
      }),
      abort: () => {},
    };
  }

  // 1. Save user messages
  for (const msg of newMessages) {
    if (msg.role === 'user') {
      await saveMessage(conversationId, 'user', typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content));
    }
  }

  // 2. Embed question
  let questionVector: number[];
  const cachedEmb = await getCachedEmbedding(question);
  if (cachedEmb) {
    questionVector = cachedEmb;
  } else {
    [questionVector] = await embed([question]);
    await setCachedEmbedding(question, questionVector);
  }

  // 3. Retrieve long-term memories
  const memories = await retrieveMemories(questionVector, 5);

  // 4. Knowledge base — two modes
  let ragChunks: string[] | undefined;
  let nativeRAGChunks: { documentId: string; filename: string; content: string; index: number }[] | undefined;

  if (ragMode === 'native') {
    // Native mode: dump all document chunks into context (long-context RAG)
    const allChunks = await getDocumentChunks();
    nativeRAGChunks = allChunks;
    ragChunks = undefined;
  } else {
    // Traditional retrieval mode
    const qHash = hashQuestion(question);
    const cachedRAG = await getCachedRAGResults(qHash);

    if (cachedRAG) {
      ragChunks = cachedRAG;
    } else if (shouldTriggerRAG(questionVector)) {
      const candidates = await search(questionVector, 10);
      if (candidates.length > 0) {
        const candidateTexts = candidates.map(c => c.metadata.text);
        const ranked = await rerank(question, candidateTexts, 4);
        const topContexts = ranked.map(r => candidateTexts[r.index]);
        ragChunks = topContexts;
        await setCachedRAGResults(qHash, topContexts);
      }
    }
  }

  // 5. Build structured context with XML anchors
  const ctx = await buildStructuredContext({
    conversationId,
    incomingMessages: newMessages,
    ragChunks,
    nativeRAGChunks,
    questionEmbedding: questionVector,
    personaPrompt: personaSystemPrompt,
  });

  // 6. Build final messages: [system with structured context] + [incoming messages]
  // The structured context goes as a single system message
  const contextMessages: ChatMessage[] = [
    {
      role: 'system',
      content: `You are a helpful assistant. The following context is organized with XML tags for efficient navigation. Use <anchors> to locate relevant sections. Cross-reference between <long_term_memory>, <knowledge_base>, and <conversation_history> as needed.\n\n${ctx.formatted}`,
    },
    ...newMessages,
  ];

  // 7. LLM call
  const result = complete(contextMessages);

  // 8. Wrap for persistence + memory extraction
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
      try { originalStream.cancel(); } catch { /* ignore lock errors */ }
    },
  });

  return { stream: persistentStream, abort: llmResult.abort };
}
