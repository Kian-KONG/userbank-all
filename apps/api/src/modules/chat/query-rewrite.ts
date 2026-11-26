import { completeJson as defaultCompleteJson } from './llm.client.js';
import type { ChatMessage, LLMJsonOptions, LLMMessage, LLMResponse } from './types.js';
import type { RagChunk, RagRetrieveResult } from '../rag/rag.client.js';
import { evidenceFromChunks, type RagEvidence } from './rag-grounding.js';

const RRF_K = 60;
const HISTORY_LIMIT = 6;
const HISTORY_TEXT_LIMIT = 400;
const REWRITE_TIMEOUT_MS = 10_000;
const MIN_STANDALONE_QUERY_CHARS = 16;

const CHIT_CHAT = /^(hi|hello|hey|thanks|thank you|ok|okay|你好|您好|哈喽|谢谢|多谢|好的|嗯+)[\s!！。.?？]*$/i;
const DEIXIS = /这|那|它|他|她|上面|刚才|这个|那个|这些|那些|\bthis\b|\bthat\b|\bthose\b|\bit\b|\bsame\b/i;

export function buildRewritePrompt(multiQueryEnabled: boolean): string {
  const lines = [
    'You rewrite the latest user message into a standalone knowledge-base search query.',
    'Resolve pronouns and ellipsis using only the provided conversation turns.',
    'Do not add brands, markets, numbers, or facts that are not in the latest message or those turns.',
    'If the latest message is a greeting, thanks, or small talk with no knowledge question, set retrieve=false.',
    'If the latest message is already a complete search query, copy it into query.',
  ];
  if (multiQueryEnabled) {
    lines.push(
      'paraphrases: up to 2 alternative phrasings of the same query; empty if retrieve=false. Do not invent new facets.',
      'Return JSON only: {"retrieve":true,"query":"...","paraphrases":["..."]}',
    );
  } else {
    lines.push('Return JSON only: {"retrieve":true,"query":"..."}');
  }
  return lines.join(' ');
}

export type RewriteSource = 'original' | 'rewrite' | 'skip' | 'chit_chat';

export interface HistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface RewriteDecision {
  retrieve: boolean;
  query: string;
  paraphrases: string[];
  source: RewriteSource;
}

export type RewriteCompleter = (
  messages: LLMMessage[],
  options?: LLMJsonOptions,
) => Promise<LLMResponse>;

export function isChitChat(question: string): boolean {
  return CHIT_CHAT.test(question.trim());
}

export function hasDeixis(question: string): boolean {
  return DEIXIS.test(question);
}

export function canSkipRewriteLlm(question: string, history: HistoryTurn[]): boolean {
  const trimmed = question.trim();
  if (history.length > 0) return false;
  if (trimmed.length < MIN_STANDALONE_QUERY_CHARS) return false;
  if (hasDeixis(trimmed)) return false;
  return true;
}

export function messageText(message: ChatMessage): string {
  if (typeof message.content === 'string') return message.content;
  return message.content.find((part) => part.type === 'text')?.text ?? '';
}

export function extractRewriteHistory(messages: ChatMessage[], limit = HISTORY_LIMIT): HistoryTurn[] {
  let lastUserIdx = -1;
  for (let i = 0; i < messages.length; i += 1) {
    if (messages[i]?.role === 'user') lastUserIdx = i;
  }
  const prior = lastUserIdx >= 0 ? messages.slice(0, lastUserIdx) : messages;
  return prior
    .filter((message): message is ChatMessage & { role: 'user' | 'assistant' } => (
      message.role === 'user' || message.role === 'assistant'
    ))
    .map((message) => ({
      role: message.role,
      text: messageText(message).slice(0, HISTORY_TEXT_LIMIT),
    }))
    .filter((turn) => turn.text.trim())
    .slice(-limit);
}

function originalDecision(query: string): RewriteDecision {
  return {
    retrieve: true,
    query,
    paraphrases: [],
    source: 'original',
  };
}

function uniqueStrings(values: string[], extraSkip?: string): string[] {
  const seen = new Set<string>();
  if (extraSkip) seen.add(extraSkip);
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function parseRewritePayload(raw: unknown, fallbackQuery: string): RewriteDecision {
  if (!raw || typeof raw !== 'object') return originalDecision(fallbackQuery);
  const row = raw as Record<string, unknown>;
  if (row.retrieve === false) {
    return {
      retrieve: false,
      query: fallbackQuery,
      paraphrases: [],
      source: 'skip',
    };
  }
  const query = typeof row.query === 'string' ? row.query.trim() : '';
  if (!query) return originalDecision(fallbackQuery);
  const paraphrases = Array.isArray(row.paraphrases)
    ? uniqueStrings(row.paraphrases.filter((item): item is string => typeof item === 'string'), query)
    : [];
  return {
    retrieve: true,
    query,
    paraphrases,
    source: 'rewrite',
  };
}

export function uniqueRetrieveQueries(
  decision: RewriteDecision,
  multiEnabled: boolean,
  count: number,
): string[] {
  const queries = [decision.query.trim()].filter(Boolean);
  if (multiEnabled) {
    for (const paraphrase of decision.paraphrases) {
      if (!queries.includes(paraphrase)) queries.push(paraphrase);
    }
  }
  return queries.slice(0, Math.max(1, count));
}

function chunkKey(chunk: RagChunk): string {
  if (chunk.chunkId) return chunk.chunkId;
  const prefix = chunk.text.slice(0, 80);
  return `${chunk.documentId}:${prefix}`;
}

function mergeEvidence(_results: RagRetrieveResult[], chunks: RagChunk[]): RagEvidence {
  if (chunks.length === 0) return 'abstain';
  return evidenceFromChunks(chunks);
}

function toCitations(chunks: RagChunk[]): RagRetrieveResult['citations'] {
  return chunks.map((chunk) => ({
    id: chunk.documentId || chunk.chunkId,
    title: chunk.filename ?? chunk.documentId ?? chunk.chunkId,
    snippet: chunk.text.slice(0, 200),
    score: chunk.score,
  }));
}

export function mergeRetrieveResults(results: RagRetrieveResult[], topK: number): RagRetrieveResult {
  const ranked = new Map<string, { chunk: RagChunk; rrf: number }>();
  let reranked = false;
  for (const result of results) {
    reranked = reranked || result.reranked;
    result.chunks.forEach((chunk, index) => {
      const key = chunkKey(chunk);
      const current = ranked.get(key);
      const rrf = 1 / (RRF_K + index + 1);
      if (!current) {
        ranked.set(key, { chunk, rrf });
        return;
      }
      current.rrf += rrf;
      if (chunk.score > current.chunk.score) {
        current.chunk = chunk;
      }
    });
  }
  const chunks = [...ranked.values()]
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, topK)
    .map((entry) => entry.chunk);
  return {
    chunks,
    citations: toCitations(chunks),
    evidence: mergeEvidence(results, chunks),
    reranked,
  };
}

function llmContent(data: LLMResponse): string {
  return data.choices?.[0]?.message?.content
    || data.choices?.[0]?.message?.reasoning_content?.split('```json')?.pop()?.split('```')?.[0]?.trim()
    || '';
}

function parseJsonContent(raw: string): unknown {
  const stripped = raw.replace(/```json\n?/g, '').replace(/```/g, '').trim();
  if (!stripped) return null;
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(stripped.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function formatHistory(history: HistoryTurn[]): string {
  if (history.length === 0) return '(none)';
  return history.map((turn) => `${turn.role}: ${turn.text}`).join('\n');
}

export async function planRetrievalQuery(input: {
  question: string;
  messages: ChatMessage[];
  rewriteEnabled: boolean;
  multiQueryEnabled?: boolean;
  completeJson?: RewriteCompleter;
}): Promise<RewriteDecision> {
  const question = input.question.trim();
  if (!input.rewriteEnabled) return originalDecision(question);

  const history = extractRewriteHistory(input.messages);
  if (isChitChat(question)) {
    return {
      retrieve: false,
      query: question,
      paraphrases: [],
      source: 'chit_chat',
    };
  }
  if (canSkipRewriteLlm(question, history)) return originalDecision(question);

  const completeJson = input.completeJson ?? defaultCompleteJson;
  try {
    const data = await completeJson([
      { role: 'system', content: buildRewritePrompt(Boolean(input.multiQueryEnabled)) },
      {
        role: 'user',
        content: `Conversation turns:\n${formatHistory(history)}\n\nLatest user message:\n${question}`,
      },
    ], {
      temperature: 0,
      maxTokens: 256,
      timeout: REWRITE_TIMEOUT_MS,
    });
    return parseRewritePayload(parseJsonContent(llmContent(data)), question);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.warn('RAG query rewrite failed; retrieving with the original question:', detail);
    return originalDecision(question);
  }
}
