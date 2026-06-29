import { embed } from '../indexing/embedding.client.js';
import { complete } from './llm.client.js';
import { retrieve } from '../knowledge/retriever/hybrid.js';
import { saveMessage, type ChatCitation } from './context.js';
import { getCachedEmbedding, setCachedEmbedding, getCachedRAGResults, setCachedRAGResults } from './cache.js';
import {
  getCachedConversationRAG,
  getKnowledgeGroupVersion,
  setCachedConversationRAG,
} from '../knowledge/knowledge-cache.js';
import { buildStructuredContext } from './context-builder.js';
import { runSkill } from '../skills/registry.js';
import { getPersonaDocumentsContent } from '../persona/persona-document.service.js';
import { createHash } from 'node:crypto';
import { getReplyStyle } from './reply-styles.service.js';
import type { ChatMessage, LLMStreamResult, TextContent } from './types.js';

// ─── Citation type ──────────────────────────────────────────────────

export type { ChatCitation } from './context.js';

// ─── Answer result ──────────────────────────────────────────────────

export interface AnswerResult extends LLMStreamResult {
  citations: ChatCitation[];
}

// ─── Options ────────────────────────────────────────────────────────

export interface ChatOptions {
  conversationId?: string;
  groupId: string;
  userSub: string;
  newMessages: ChatMessage[];
  personaSystemPrompt?: string;
  personaName?: string;
  personaId?: string;
  personaNames?: Record<string, string>;
  ragMode?: 'retrieval' | 'native';
  styleId?: string;
  deferPersistence?: boolean;
  skipUserPersistence?: boolean;
  model?: string;
  llmApiUrl?: string;
  llmApiKey?: string;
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

export async function answer(options: ChatOptions): Promise<AnswerResult> {
  const {
    conversationId,
    groupId,
    userSub,
    newMessages,
    personaSystemPrompt,
    personaName,
    personaId,
    personaNames,
    ragMode = 'retrieval',
    styleId,
    deferPersistence = false,
    skipUserPersistence = false,
    model,
    llmApiUrl,
    llmApiKey,
  } = options;
  const question = extractQuestion(newMessages);

  if (!question.trim()) {
    return {
      stream: new ReadableStream<string>({
        start(controller) { controller.enqueue('Please ask a question.'); controller.close(); },
      }),
      abort: () => {},
      usage: null,
      citations: [],
    };
  }

  // 1. Persist only the latest user turn (client may send full history)
  const lastUser = [...newMessages].reverse().find(m => m.role === 'user');
  if (lastUser && conversationId && !deferPersistence && !skipUserPersistence) {
    const content = typeof lastUser.content === 'string'
      ? lastUser.content
      : JSON.stringify(lastUser.content);
    await saveMessage(conversationId, 'user', content);
  }

  // 2. Embed question (retries + optional degrade without failing the chat)
  let questionVector: number[] | undefined;
  const cachedEmb = await getCachedEmbedding(question);
  if (cachedEmb) {
    questionVector = cachedEmb;
  } else {
    const vectors = await embed([question], { softFail: true });
    if (vectors?.[0]) {
      questionVector = vectors[0];
      await setCachedEmbedding(question, questionVector);
    } else {
      console.warn('Embedding unavailable; continuing without vector RAG and memory retrieval.');
    }
  }

  // 3. Knowledge base — two modes (memory retrieval happens inside buildStructuredContext)
  let ragChunks: string[] | undefined;
  let nativeRAGChunks: { documentId: string; filename: string; content: string; chunkIndex: number; sourcePageNumber?: number | null; pageNumber: number }[] | undefined;
  let citations: ChatCitation[] = [];

  if (ragMode === 'native') {
    const { getAllChunksForNativeRag } = await import('../knowledge/document.service.js');
    const chunks = await getAllChunksForNativeRag(groupId, userSub);
    nativeRAGChunks = chunks;
    ragChunks = undefined;
    const seen = new Set<string>();
    for (const c of chunks) {
      if (!seen.has(c.documentId)) {
        seen.add(c.documentId);
        citations.push({
          id: c.documentId,
          title: c.filename,
          snippet: c.content.slice(0, 200),
          chunkIndex: c.chunkIndex,
        });
      }
    }
  } else {
    const qHash = hashQuestion(question);
    const groupVersion = await getKnowledgeGroupVersion(groupId);
    const cachedRAG = await getCachedRAGResults(qHash, groupId, groupVersion, personaId);

    if (cachedRAG) {
      ragChunks = cachedRAG.texts;
      if (cachedRAG.citations.length > 0) {
        citations = cachedRAG.citations.map(c => ({ id: c.id, title: c.title, snippet: c.snippet }));
      }
    } else {
      const convCached = conversationId
        ? await getCachedConversationRAG(conversationId, groupId, groupVersion, personaId)
        : null;

      const trigger = await runSkill('rag-trigger', {
        questionEmbedding: questionVector ?? undefined,
        conversationId: conversationId || undefined,
      });

      if (!trigger.shouldTrigger && convCached) {
        ragChunks = convCached.texts;
        citations = convCached.citations.map(c => ({ id: c.id, title: c.title, snippet: c.snippet }));
      } else if (trigger.shouldTrigger) {
        const results = await retrieve(question, groupId, {
          topK: 4,
          userSub,
          queryVector: questionVector,
        });

        if (results.length > 0) {
          ragChunks = results.map(r => r.text);
          citations = results.map(r => ({
            id: r.documentId,
            title: r.filename,
            snippet: r.text.slice(0, 200),
          }));
          const cachedPayload = {
            texts: ragChunks,
            citations: citations.map(c => ({ id: c.id, title: c.title, snippet: c.snippet })),
          };
          await setCachedRAGResults(qHash, groupId, groupVersion, personaId, cachedPayload.texts, cachedPayload.citations);
          if (conversationId) {
            await setCachedConversationRAG(conversationId, groupId, groupVersion, personaId, cachedPayload);
          }
        }
      }
    }
  }

  // 4. Build structured context with XML anchors (includes memory retrieval)
  const ctx = await buildStructuredContext({
    conversationId,
    incomingMessages: newMessages,
    ragChunks,
    nativeRAGChunks,
    questionEmbedding: questionVector ?? undefined,
    personaPrompt: personaSystemPrompt,
    personaNames,
  });

  // 4b. Fetch persona documents if persona is selected
  let personaDocsContent = '';
  if (personaId) {
    personaDocsContent = await getPersonaDocumentsContent(personaId);
  }

  // 5. Build final messages: [system with structured context] + [incoming messages]
  const interviewStyle = await getReplyStyle(styleId || 'interview');
  const stylePrompt = interviewStyle?.prompt || '';
  const identityPrefix = personaName
    ? `You are ${personaName}. Other participants may have already responded to the latest user message. Reply only as yourself, in character. Do not speak for others.\n\n`
    : '';
  let systemContent = `${identityPrefix}${stylePrompt}\n\nThe following context is organized with XML tags for efficient navigation. Use <anchors> to locate relevant sections. Cross-reference between <long_term_memory>, <knowledge_base>, and <conversation_history> as needed.\n\n${ctx.formatted}`;
  if (personaDocsContent) {
    systemContent += `\n\n<persona_knowledge>\n${personaDocsContent}\n</persona_knowledge>`;
  }

  const contextMessages: ChatMessage[] = [
    {
      role: 'system',
      content: systemContent,
    },
    ...newMessages,
  ];

  // 6. LLM call
  const llmResult = complete(contextMessages, { model, apiUrl: llmApiUrl, apiKey: llmApiKey });

  // 7. Wrap for persistence + memory extraction (skipped when deferring to route handler)
  if (deferPersistence || !conversationId) {
    return {
      stream: llmResult.stream,
      abort: llmResult.abort,
      get usage() { return llmResult.usage; },
      citations,
    };
  }

  const result = wrapStreamWithMemory(llmResult, conversationId, question, citations, personaId);

  return {
    stream: result.stream,
    abort: result.abort,
    get usage() { return llmResult.usage; },
    citations,
  };
}

function wrapStreamWithMemory(
  llmResult: LLMStreamResult,
  conversationId: string,
  userQuestion: string,
  citations: ChatCitation[],
  personaId?: string,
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
              await saveMessage(conversationId, 'assistant', fullResponse, citations, personaId);
              runSkill('memory-extractor', {
                conversationId,
                userMessage: userQuestion,
                assistantResponse: fullResponse,
              }).catch((err) => console.warn('Memory extraction failed:', err));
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

  return { stream: persistentStream, abort: () => { llmResult.abort(); persistentStream.cancel().catch(() => {}); }, usage: llmResult.usage };
}
