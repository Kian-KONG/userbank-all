import { embed } from '../indexing/embedding.client.js';
import { search, getDocumentChunks } from '../indexing/vectorStore.client.js';
import { rerank } from './reranker.client.js';
import { complete } from './llm.client.js';
import { saveMessage, saveMessages } from './context.js';
import { getCachedEmbedding, setCachedEmbedding, getCachedRAGResults, setCachedRAGResults, getCachedDocChunks, setCachedDocChunks } from './cache.js';
import { buildStructuredContext } from './context-builder.js';
import { runSkill } from '../skills/registry.js';
import { getPersonaDocumentsContent } from '../persona/persona-document.service.js';
import { createHash } from 'node:crypto';
import type { ChatMessage, LLMStreamResult, TextContent } from './types.js';

// ─── Citation type ──────────────────────────────────────────────────

export interface ChatCitation {
  id: string;
  title: string;
  url: string;
  snippet: string;
}

// ─── Answer result ──────────────────────────────────────────────────

export interface AnswerResult extends LLMStreamResult {
  citations: ChatCitation[];
}

// ─── Options ────────────────────────────────────────────────────────

export interface ChatOptions {
  conversationId: string;
  newMessages: ChatMessage[];
  personaSystemPrompt?: string;
  personaId?: string;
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

export async function answer(options: ChatOptions): Promise<AnswerResult> {
  const { conversationId, newMessages, personaSystemPrompt, personaId, ragMode = 'retrieval' } = options;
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

  // 1. Save user messages
  const userMsgs = newMessages.filter(m => m.role === 'user');
  if (userMsgs.length > 0) {
    await saveMessages(conversationId, userMsgs.map(m => ({
      role: 'user' as const,
      content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
    })));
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

  // 3. Knowledge base — two modes (memory retrieval happens inside buildStructuredContext)
  let ragChunks: string[] | undefined;
  let nativeRAGChunks: { documentId: string; filename: string; content: string; index: number }[] | undefined;
  let citations: ChatCitation[] = [];

  if (ragMode === 'native') {
    let allChunks = await getCachedDocChunks();
    if (!allChunks) {
      allChunks = await getDocumentChunks();
      setCachedDocChunks(allChunks).catch(() => {});
    }
    nativeRAGChunks = allChunks;
    ragChunks = undefined;
    const seen = new Set<string>();
    for (const c of allChunks) {
      if (!seen.has(c.documentId)) {
        seen.add(c.documentId);
        citations.push({ id: c.documentId, title: c.filename, url: '', snippet: c.content.slice(0, 200) });
      }
    }
  } else {
    const qHash = hashQuestion(question);
    const cachedRAG = await getCachedRAGResults(qHash);

    if (cachedRAG) {
      ragChunks = cachedRAG.texts;
      if (cachedRAG.citations.length > 0) {
        citations = cachedRAG.citations.map(c => ({ id: c.id, title: c.title, url: '', snippet: c.snippet }));
      }
    } else {
      const trigger = await runSkill('rag-trigger', { questionEmbedding: questionVector, conversationId });
      if (trigger.shouldTrigger) {
        const candidates = await search(questionVector, 10);
        if (candidates.length > 0) {
          const candidateTexts = candidates.map(c => c.metadata.text);
          const ranked = await rerank(question, candidateTexts, 4);
          const topContexts = ranked.map(r => candidateTexts[r.index]);
          ragChunks = topContexts;

          // Build citations from ranked candidates
          const cacheCitations: { id: string; title: string; snippet: string }[] = [];
          for (const r of ranked) {
            const c = candidates[r.index];
            cacheCitations.push({
              id: c.metadata.documentId,
              title: c.metadata.sourceFile,
              snippet: c.metadata.text.slice(0, 200),
            });
          }
          citations = cacheCitations.map(c => ({ id: c.id, title: c.title, url: '', snippet: c.snippet }));
          await setCachedRAGResults(qHash, topContexts, cacheCitations);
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
    questionEmbedding: questionVector,
    personaPrompt: personaSystemPrompt,
  });

  // 4b. Fetch persona documents if persona is selected
  let personaDocsContent = '';
  if (personaId) {
    personaDocsContent = await getPersonaDocumentsContent(personaId);
  }

  // 5. Build final messages: [system with structured context] + [incoming messages]
  let systemContent = `You are a helpful assistant. The following context is organized with XML tags for efficient navigation. Use <anchors> to locate relevant sections. Cross-reference between <long_term_memory>, <knowledge_base>, and <conversation_history> as needed.\n\n${ctx.formatted}`;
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

  // 7. Wrap for persistence + memory extraction
  const result = wrapStreamWithMemory(llmResult, conversationId, question);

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
