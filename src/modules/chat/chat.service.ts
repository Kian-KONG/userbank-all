import { embed } from '../indexing/embedding.client.js';
import { search, getDocumentChunks } from '../indexing/vectorStore.client.js';
import { rerank } from './reranker.client.js';
import { complete } from './llm.client.js';
import { saveMessage, type ChatCitation } from './context.js';
import { getCachedEmbedding, setCachedEmbedding, getCachedRAGResults, setCachedRAGResults, getCachedDocChunks, setCachedDocChunks } from './cache.js';
import { buildStructuredContext } from './context-builder.js';
import { runSkill } from '../skills/registry.js';
import { getPersonaDocumentsContent } from '../persona/persona-document.service.js';
import { createHash } from 'node:crypto';
import { env } from '../../config/env.js';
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
  newMessages: ChatMessage[];
  personaSystemPrompt?: string;
  personaName?: string;
  personaId?: string;
  personaNames?: Record<string, string>;
  ragMode?: 'retrieval' | 'native';
  styleId?: string;
  deferPersistence?: boolean;
  skipUserPersistence?: boolean;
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
    newMessages,
    personaSystemPrompt,
    personaName,
    personaId,
    personaNames,
    ragMode = 'retrieval',
    styleId,
    deferPersistence = false,
    skipUserPersistence = false,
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
  let nativeRAGChunks: { documentId: string; filename: string; content: string; index: number }[] | undefined;
  let citations: ChatCitation[] = [];

  if (ragMode === 'native') {
    let allChunks = await getCachedDocChunks(groupId);
    if (!allChunks) {
      allChunks = await getDocumentChunks(groupId);
      setCachedDocChunks(groupId, allChunks).catch(() => {});
    }
    nativeRAGChunks = allChunks;
    ragChunks = undefined;
    const seen = new Set<string>();
    for (const c of allChunks) {
      if (!seen.has(c.documentId)) {
        seen.add(c.documentId);
        citations.push({ id: c.documentId, title: c.filename, snippet: c.content.slice(0, 200), chunkIndex: c.index });
      }
    }
  } else if (questionVector) {
    const qHash = hashQuestion(question);
    const cachedRAG = await getCachedRAGResults(qHash, groupId, personaId);

    if (cachedRAG) {
      ragChunks = cachedRAG.texts;
      if (cachedRAG.citations.length > 0) {
        citations = cachedRAG.citations.map(c => ({ id: c.id, title: c.title, snippet: c.snippet }));
      }
    } else {
      const trigger = await runSkill('rag-trigger', {
        questionEmbedding: questionVector,
        conversationId: conversationId || undefined,
      });
      if (trigger.shouldTrigger) {
        const candidates = await search(questionVector, groupId, 10);
        const relevantCandidates = candidates.filter(c => c.score >= env.RAG_SEARCH_THRESHOLD);
        if (relevantCandidates.length > 0) {
          const candidateTexts = relevantCandidates.map(c => c.metadata.text);
          const ranked = await rerank(question, candidateTexts, 4, { fallbackToSearchOrder: true });
          const goodRanked = ranked.filter(r => r.score >= env.RAG_RERANK_THRESHOLD);

          if (goodRanked.length > 0) {
            const topContexts = goodRanked.map(r => candidateTexts[r.index]);
            ragChunks = topContexts;

            const cacheCitations: { id: string; title: string; snippet: string; chunkIndex?: number }[] = [];
            for (const r of goodRanked) {
              const c = relevantCandidates[r.index];
              cacheCitations.push({
                id: c.metadata.documentId,
                title: c.metadata.sourceFile,
                snippet: c.metadata.text.slice(0, 200),
                chunkIndex: c.metadata.chunkIndex,
              });
            }
            citations = cacheCitations.map(c => ({ id: c.id, title: c.title, snippet: c.snippet, chunkIndex: c.chunkIndex }));
            await setCachedRAGResults(qHash, groupId, personaId, topContexts, cacheCitations);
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
  const llmResult = complete(contextMessages);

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
