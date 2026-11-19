import { env } from '../../config/env.js';
import { complete } from './llm.client.js';
import { saveMessage, type ChatCitation } from './context.js';
import { buildStructuredContext } from './context-builder.js';
import { runSkill } from '../skills/registry.js';
import { getPersonaDocumentsContent } from '../persona/persona-document.service.js';
import { getReplyStyle } from './reply-styles.service.js';
import { isRagServiceConfigured, ragQueryTable, ragRetrieve, type RagChunk, type RagRetrieveResult } from '../rag/rag.client.js';
import { formatSurveyTable } from './context-builder.js';
import { gatherToolContext, webSearchToolsForChat } from '../agent/register.js';
import { shouldOfferWebSearch, webSearchIntent } from '../agent/web-search-intent.js';
import type { ToolEvent } from '../agent/types.js';
import type { ChatMessage, LLMStreamResult, TextContent } from './types.js';
import {
  attachEvidenceToCitations,
  classifyRagEvidence,
  knowledgePromptForEvidence,
  type RagEvidence,
} from './rag-grounding.js';
import {
  mergeRetrieveResults,
  planRetrievalQuery,
  uniqueRetrieveQueries,
  type RewriteDecision,
} from './query-rewrite.js';

// ─── Citation type ──────────────────────────────────────────────────

export type { ChatCitation } from './context.js';

// ─── Answer result ──────────────────────────────────────────────────

export interface AnswerResult extends LLMStreamResult {
  citations: ChatCitation[];
  evidence?: RagEvidence;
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
  temperature?: number;
  ragMode?: 'retrieval' | 'native';
  styleId?: string;
  deferPersistence?: boolean;
  skipUserPersistence?: boolean;
  /** Row id of the already-persisted current user turn (excluded from history). */
  currentUserMessageId?: string;
  model?: string;
  llmApiUrl?: string;
  llmApiKey?: string;
  onToolEvent?: (event: ToolEvent) => void;
}

function extractQuestion(messages: ChatMessage[]): string {
  const lastUser = [...messages].reverse().find(m => m.role === 'user');
  if (!lastUser) return '';
  if (typeof lastUser.content === 'string') return lastUser.content;
  return (lastUser.content as TextContent[])?.find(c => c.type === 'text')?.text ?? '';
}

async function retrieveWithQueries(
  plan: RewriteDecision,
  groupId: string,
  topK: number,
): Promise<RagRetrieveResult> {
  const queries = uniqueRetrieveQueries(
    plan,
    env.RAG_MULTI_QUERY_ENABLED,
    env.RAG_MULTI_QUERY_COUNT,
  );
  const settled = await Promise.allSettled(
    queries.map((query) => ragRetrieve({ query, groupId, topK })),
  );
  const ok: RagRetrieveResult[] = [];
  for (const row of settled) {
    if (row.status === 'fulfilled') {
      ok.push(row.value);
      continue;
    }
    console.warn('RAG retrieve query failed; continuing with remaining queries:', row.reason);
  }
  if (ok.length === 0) {
    throw new Error('RAG retrieve failed for all queries');
  }
  return mergeRetrieveResults(ok, topK);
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
    currentUserMessageId,
    model,
    llmApiUrl,
    llmApiKey,
    temperature,
    onToolEvent,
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
  let savedUserMessageId = currentUserMessageId;
  if (lastUser && conversationId && !deferPersistence && !skipUserPersistence) {
    const content = typeof lastUser.content === 'string'
      ? lastUser.content
      : JSON.stringify(lastUser.content);
    const saved = await saveMessage(conversationId, 'user', content);
    savedUserMessageId = saved.id;
  }

  // 2. Optional remote RAG via userbank-rag (softFail — never block chat)
  let ragChunks: string[] | undefined;
  let retrievedChunks: RagChunk[] = [];
  let citations: ChatCitation[] = [];
  let surveyTable: string | undefined;
  let hasSurveyTable = false;
  let evidence: RagEvidence | undefined;
  const ragConfigured = isRagServiceConfigured();

  if (ragConfigured) {
    let retrieveEvidence: RagEvidence = 'abstain';
    try {
      const plan = await planRetrievalQuery({
        question,
        messages: newMessages,
        rewriteEnabled: env.RAG_QUERY_REWRITE_ENABLED,
        multiQueryEnabled: env.RAG_MULTI_QUERY_ENABLED,
      });
      if (plan.retrieve) {
        const result = await retrieveWithQueries(plan, groupId, 5);
        retrieveEvidence = result.evidence;
        retrievedChunks = result.chunks;
        if (result.chunks.length > 0) {
          ragChunks = result.chunks.map((c) => c.text);
          citations = result.citations.map((c) => ({
            id: c.id,
            title: c.title,
            snippet: c.snippet,
            score: c.score,
          }));
          const surveyHits = result.chunks.filter(isSurveyChunk);
          const genericHits = result.chunks.filter(isGenericTableChunk);
          const tableHits = surveyHits.length > 0 ? surveyHits : genericHits;
          const tableKind = surveyHits.length > 0 ? 'survey' : 'generic';
          if (tableHits.length > 0) {
            try {
              const questions = uniqueQuestions(tableHits);
              const documentIds = uniqueDocumentIds(tableHits);
              const table = await ragQueryTable({
                groupId,
                query: plan.query,
                documentIds: documentIds.length > 0 ? documentIds : undefined,
                questions,
                tableKind,
              });
              hasSurveyTable = table.rowCount > 0
                || (table.columns.length > 0 && table.rows.length > 0);
              surveyTable = formatSurveyTable(table, tableKind);
              if (table.sql) {
                citations.push({
                  id: documentIds[0] || `${tableKind}-table`,
                  title: tableKind === 'generic' ? 'Spreadsheet table' : 'Survey table',
                  snippet: table.sql.slice(0, 200),
                });
              }
            } catch (err) {
              console.warn('Survey table query failed; continuing with retrieved chunks:', err);
            }
          }
        }
      }
    } catch (err) {
      console.warn('RAG retrieve failed; continuing without knowledge context:', err);
      retrieveEvidence = 'abstain';
    }

    evidence = classifyRagEvidence({
      chunkCount: retrievedChunks.length,
      hasSurveyTable,
      retrieveEvidence,
      chunks: retrievedChunks,
    });
    if (evidence === 'abstain') {
      ragChunks = undefined;
      citations = [];
    }
    citations = attachEvidenceToCitations(citations, evidence);
  }

  // 2b. Web search after RAG/survey — never replaces survey SQL.
  let toolNotes = '';
  const webTools = webSearchToolsForChat();
  const knowledgeMissed = evidence !== 'grounded' && evidence !== 'low_evidence';
  const searchIntent = webSearchIntent(question);
  if (
    env.AGENT_TOOLS_ENABLED
    && webTools.length > 0
    && shouldOfferWebSearch({ intent: searchIntent, knowledgeMissed })
  ) {
    try {
      const gathered = await gatherToolContext({
        question,
        groupId,
        onEvent: onToolEvent,
        model,
        apiUrl: llmApiUrl,
        apiKey: llmApiKey,
        tools: webTools,
        knowledgeMissed,
        webSearchIntent: searchIntent,
        personaName: personaName ?? Object.values(personaNames ?? {})[0],
      });
      toolNotes = gathered.notes;
      if (gathered.citations.length > 0) {
        citations = [...citations, ...gathered.citations];
      }
    } catch (err) {
      console.warn('Agent tools failed; continuing without web search:', err);
    }
  }

  // 3. Build structured context (recent memories + optional RAG)
  const ctx = await buildStructuredContext({
    conversationId,
    incomingMessages: newMessages,
    currentUserMessageId: savedUserMessageId,
    ragChunks,
    ragEvidence: evidence,
    ragAttempted: ragConfigured,
    personaPrompt: personaSystemPrompt,
    personaNames,
    surveyTable,
  });

  // 4. Fetch persona documents if persona is selected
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
  const grounding = evidence ? `${knowledgePromptForEvidence(evidence)}\n\n` : '';
  let systemContent = `${identityPrefix}${stylePrompt}\n\n${grounding}The following context is organized with XML tags for efficient navigation. Use <anchors> to locate relevant sections. Cross-reference between <long_term_memory>, <knowledge_base>, <survey_table>, <persona_knowledge>, <tool_results>, and <conversation_history> as needed. Every number, percentage, price, date, sample size, or statistic must appear verbatim in <knowledge_base>, <survey_table>, <persona_knowledge>, or <tool_results>; do not invent numbers.\n\n${ctx.formatted}`;
  if (personaDocsContent) {
    systemContent += `\n\n<persona_knowledge>\n${personaDocsContent}\n</persona_knowledge>`;
  }
  if (toolNotes) {
    systemContent += `\n\n<tool_results source="web_search">\nThese are web search results. They are a valid source. Use them when answering public facts, say the information comes from web search, and cite URLs.\n${toolNotes}\n</tool_results>`;
  }

  const contextMessages: ChatMessage[] = [
    {
      role: 'system',
      content: systemContent,
    },
    ...newMessages,
  ];

  // 6. LLM call
  const llmResult = complete(contextMessages, { model, apiUrl: llmApiUrl, apiKey: llmApiKey, temperature });

  // 7. Wrap for persistence + memory extraction (skipped when deferring to route handler)
  if (deferPersistence || !conversationId) {
    return {
      stream: llmResult.stream,
      abort: llmResult.abort,
      get usage() { return llmResult.usage; },
      citations,
      evidence,
    };
  }

  const result = wrapStreamWithMemory(llmResult, conversationId, question, citations, personaId, evidence);

  return {
    stream: result.stream,
    abort: result.abort,
    get usage() { return llmResult.usage; },
    citations,
    evidence,
  };
}

export function wrapStreamWithMemory(
  llmResult: LLMStreamResult,
  conversationId: string,
  userQuestion: string,
  citations: ChatCitation[],
  personaId?: string,
  evidence?: RagEvidence,
): LLMStreamResult {
  let fullResponse = '';
  const originalStream = llmResult.stream;
  let reader: ReadableStreamDefaultReader<string> | null = null;

  const persistentStream = new ReadableStream<string>({
    async start(controller) {
      reader = originalStream.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            if (fullResponse) {
              await saveMessage(conversationId, 'assistant', fullResponse, citations, personaId, evidence);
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
      // start() holds the reader lock, so originalStream.cancel() would reject
      // (unhandled) and never abort the upstream fetch. Cancel via the reader
      // and abort the LLM request explicitly; abort() is idempotent.
      llmResult.abort();
      reader?.cancel().catch(() => {});
    },
  });

  return {
    stream: persistentStream,
    abort: () => {
      llmResult.abort();
      persistentStream.cancel().catch(() => {});
    },
    get usage() { return llmResult.usage; },
  };
}

function isSurveyChunk(chunk: RagChunk): boolean {
  const meta = chunk.metadata ?? {};
  if (meta.table_kind === 'generic') return false;
  if (meta.chunk_type === 'excel_catalog' || meta.sheet_kind === 'crosstab') return true;
  const text = chunk.text.trim();
  return text.startsWith('Survey catalog |') || meta.chunk_type === 'excel_crosstab';
}

function isGenericTableChunk(chunk: RagChunk): boolean {
  const meta = chunk.metadata ?? {};
  if (meta.table_kind === 'generic' || meta.chunk_type === 'excel_schema') return true;
  return chunk.text.trim().startsWith('Table catalog |');
}

export { isSurveyChunk, isGenericTableChunk };

function uniqueQuestions(chunks: RagChunk[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const chunk of chunks) {
    const question = String(chunk.metadata?.question ?? '').trim();
    if (!question || seen.has(question)) continue;
    seen.add(question);
    out.push(question);
  }
  return out;
}

function uniqueDocumentIds(chunks: RagChunk[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const chunk of chunks) {
    const id = chunk.documentId.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
