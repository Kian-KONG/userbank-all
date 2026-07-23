import { embed } from '../indexing/embedding.client.js';
import { complete } from './llm.client.js';
import { saveMessage, type ChatCitation } from './context.js';
import { buildStructuredContext } from './context-builder.js';
import { runSkill } from '../skills/registry.js';
import { getPersonaDocumentsContent } from '../persona/persona-document.service.js';
import { getReplyStyle } from './reply-styles.service.js';
import { isRagServiceConfigured, ragRetrieve } from '../rag/rag.client.js';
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

export async function answer(options: ChatOptions): Promise<AnswerResult> {
  const {
    conversationId,
    groupId,
    newMessages,
    personaSystemPrompt,
    personaName,
    personaId,
    personaNames,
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

  // 2. Optional embedding for memory only (never fail the chat)
  let questionVector: number[] | undefined;
  const vectors = await embed([question], { softFail: true });
  if (vectors?.[0]) {
    questionVector = vectors[0];
  } else {
    console.warn('Embedding unavailable; continuing without memory retrieval.');
  }

  // 3. Optional remote RAG via userbank-rag (softFail — never block chat)
  let ragChunks: string[] | undefined;
  let citations: ChatCitation[] = [];

  if (isRagServiceConfigured()) {
    try {
      const result = await ragRetrieve({
        query: question,
        groupId,
        topK: 4,
      });
      if (result.chunks.length > 0) {
        ragChunks = result.chunks.map((c) => c.text);
        citations = result.citations.map((c) => ({
          id: c.id,
          title: c.title,
          snippet: c.snippet,
        }));
      }
    } catch (err) {
      console.warn('RAG retrieve failed; continuing without knowledge context:', err);
    }
  }

  // 4. Build structured context (includes memory when embedding available)
  const ctx = await buildStructuredContext({
    conversationId,
    incomingMessages: newMessages,
    ragChunks,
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
