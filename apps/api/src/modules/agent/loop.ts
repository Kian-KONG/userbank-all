import { env } from '../../config/env.js';
import { completeJson } from '../chat/llm.client.js';
import type { ChatCitation } from '../chat/context.js';
import type { LLMMessage } from '../chat/types.js';
import { extractJsonObject } from './parse-json.js';
import { listTools } from './registry.js';
import { isWebSearchConfigured } from './search-web.js';
import type { AgentTool, ToolContext, ToolDecision, ToolEvent } from './types.js';
import { webSearchIntent, type WebSearchIntent } from './web-search-intent.js';

/**
 * Build a search-engine-friendly query for the forced fallback search.
 * The raw question often contains pleasantries and second-person pronouns
 * ("APEC 你的发言很好啊，你是如何准备发言稿的？") which search engines cannot
 * resolve. With a persona name we substitute the pronouns, drop filler
 * clauses, and make sure the persona name leads the query.
 */
export function buildForcedSearchQuery(question: string, personaName?: string): string {
  const trimmed = question.trim();
  const name = personaName?.trim();
  if (!name) return trimmed;

  let text = trimmed
    .replace(/您/g, '你')
    .replace(/你们/g, name)
    .replace(/你的/g, `${name}的`)
    .replace(/你/g, name);

  // Drop purely conversational clauses (praise/filler) between separators.
  const FILLER_RE = /很好|不错|太棒|厉害|精彩|真棒|哈哈|呵呵|请问|麻烦|能不能|可以吗/;
  const clauses = text
    .split(/[，,。！!？?；;、\n]+/)
    .map((clause) => clause.trim())
    .filter(Boolean);
  const kept = clauses.filter((clause) => !FILLER_RE.test(clause));
  if (kept.length > 0) text = kept.join(' ');

  if (!text.includes(name)) text = `${name} ${text}`;
  // Re-attach leading Latin acronyms/brands (e.g. "APEC") from dropped clauses.
  const droppedLead = clauses
    .filter((clause) => !kept.includes(clause))
    .map((clause) => clause.match(/^[A-Za-z][A-Za-z0-9._-]*/)?.[0])
    .filter((token): token is string => Boolean(token));
  for (const token of droppedLead) {
    if (!text.includes(token)) text = `${token} ${text}`;
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, 128);
}

export interface GatherToolContextOptions {
  question: string;
  groupId: string;
  onEvent?: (event: ToolEvent) => void;
  model?: string;
  apiUrl?: string;
  apiKey?: string;
  tools?: AgentTool[];
  decide?: (messages: LLMMessage[]) => Promise<ToolDecision>;
  /** RAG/survey returned nothing — prefer web_search for public facts. */
  knowledgeMissed?: boolean;
  /** Precomputed search intent; defaults to webSearchIntent(question). */
  webSearchIntent?: WebSearchIntent;
  /** Display name of the persona answering, so "you/your" resolves in search queries. */
  personaName?: string;
}

export interface GatherToolContextResult {
  notes: string;
  citations: ChatCitation[];
}

function isWebSearchAvailable(): boolean {
  return isWebSearchConfigured();
}

export function toolsForChat(): AgentTool[] {
  return listTools().filter((tool) => {
    if (tool.name === 'web_search') return isWebSearchAvailable();
    if (tool.name === 'knowledge_search') return Boolean(env.RAG_SERVICE_URL?.trim());
    return true;
  });
}

/** Chat already runs fixed RAG/survey retrieve; only expose web search afterwards. */
export function webSearchToolsForChat(): AgentTool[] {
  return listTools().filter((tool) => tool.name === 'web_search' && isWebSearchAvailable());
}

export function parseToolDecision(raw: Record<string, unknown> | null): ToolDecision {
  if (!raw) return { action: 'final' };
  const action = raw.action;
  if (action === 'final') return { action: 'final' };
  if (action !== 'tool') return { action: 'final' };

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return { action: 'final' };

  const args = raw.args && typeof raw.args === 'object' && !Array.isArray(raw.args)
    ? raw.args as Record<string, unknown>
    : {};
  return { action: 'tool', name, args };
}

export function shouldForceWebSearch(input: {
  question: string;
  knowledgeMissed: boolean;
  webSearchCount: number;
  intent?: WebSearchIntent;
}): boolean {
  if (!input.knowledgeMissed || input.webSearchCount > 0) return false;
  const intent = input.intent ?? webSearchIntent(input.question);
  return intent === 'likely';
}

function buildDecidePrompt(
  tools: AgentTool[],
  knowledgeMissed: boolean,
  intent: WebSearchIntent,
  personaName?: string,
): string {
  const catalog = tools.map((tool) => `- ${tool.name}: ${tool.description}`).join('\n');
  const examples = tools.map((tool) => {
    if (tool.name === 'web_search') {
      return '{"action":"tool","name":"web_search","args":{"query":"..."}}';
    }
    if (tool.name === 'knowledge_search') {
      return '{"action":"tool","name":"knowledge_search","args":{"query":"..."}}';
    }
    return `{"action":"tool","name":"${tool.name}","args":{}}`;
  });
  const miss = knowledgeMissed
    ? (intent === 'likely'
      ? [
          'Internal document search returned no relevant hits for this question.',
          'The question looks like it needs current public facts (news, products, prices, or named launches).',
          'You MUST call web_search with a specific query.',
          'Return {"action":"final"} only for greetings.',
        ].join('\n')
      : [
          'Internal document search returned no relevant hits for this question.',
          'Call web_search only if the answer depends on current public facts, news, prices, or named products on the web.',
          'For persona identity, opinions, or questions you can answer in character without public facts, return {"action":"final"}.',
          'Do not search the web for greetings or self-introduction.',
        ].join('\n'))
    : [
        'Call a tool only if you need information you do not already have.',
        'Internal documents and survey tables are already retrieved — do not search the knowledge base again.',
        'Use web_search only for current public facts, news, or product information that is not in the retrieved context.',
        'If you are ready to answer as the persona, return {"action":"final"}.',
      ].join('\n');
  const persona = personaName?.trim()
    ? [
        `The user is talking to the persona "${personaName.trim()}".`,
        `In the question, "you/your" (你/您/你的) refers to ${personaName.trim()}.`,
        `When calling web_search, write a standalone search query: include "${personaName.trim()}" when the question is about this persona's actions, speeches, or history, and drop greetings or praise.`,
      ].join('\n')
    : '';
  return `You can optionally call tools before answering. Reply with JSON only, one of:
${examples.join('\n')}
{"action":"final"}

Available tools:
${catalog}
${persona ? `\n${persona}\n` : ''}
${miss}
Do not call the same tool with the same query twice.`;
}

async function defaultDecide(
  messages: LLMMessage[],
  options: Pick<GatherToolContextOptions, 'model' | 'apiUrl' | 'apiKey'>,
): Promise<ToolDecision> {
  const data = await completeJson(messages, {
    model: options.model,
    apiUrl: options.apiUrl,
    apiKey: options.apiKey,
    temperature: 0.1,
    maxTokens: 800,
    timeout: 60_000,
  });
  const text = data.choices?.[0]?.message?.content
    || data.choices?.[0]?.message?.reasoning_content
    || '';
  return parseToolDecision(extractJsonObject(text));
}

export async function gatherToolContext(
  options: GatherToolContextOptions,
): Promise<GatherToolContextResult> {
  const tools = options.tools ?? toolsForChat();
  if (tools.length === 0) {
    return { notes: '', citations: [] };
  }

  const toolByName = new Map(tools.map((tool) => [tool.name, tool]));
  const personaName = options.personaName?.trim() || undefined;
  const ctx: ToolContext = { groupId: options.groupId, question: options.question, personaName };
  const notes: string[] = [];
  const citations: ChatCitation[] = [];
  const seen = new Set<string>();
  let webSearches = 0;

  const knowledgeMissed = Boolean(options.knowledgeMissed);
  const intent = options.webSearchIntent ?? webSearchIntent(options.question);
  const messages: LLMMessage[] = [
    { role: 'system', content: buildDecidePrompt(tools, knowledgeMissed, intent, personaName) },
    {
      role: 'user',
      content: knowledgeMissed
        ? `${options.question}\n\n(Internal knowledge search: no hits.)`
        : options.question,
    },
  ];

  const decide = options.decide
    ?? ((next: LLMMessage[]) => defaultDecide(next, options));

  for (let i = 0; i < env.AGENT_MAX_TOOL_ITERS; i++) {
    const decision = await decide(messages);
    if (decision.action !== 'tool') break;

    const key = `${decision.name}:${JSON.stringify(decision.args)}`;
    if (seen.has(key)) {
      messages.push({ role: 'assistant', content: JSON.stringify(decision) });
      messages.push({ role: 'user', content: 'You already called this tool with the same arguments. Return {"action":"final"}.' });
      continue;
    }
    seen.add(key);

    if (decision.name === 'web_search' && webSearches >= env.AGENT_MAX_WEB_SEARCHES) {
      messages.push({ role: 'assistant', content: JSON.stringify(decision) });
      messages.push({ role: 'user', content: 'Web search budget exhausted. Return {"action":"final"} and answer with what you have.' });
      continue;
    }

    const tool = toolByName.get(decision.name);
    if (!tool) {
      messages.push({ role: 'assistant', content: JSON.stringify(decision) });
      messages.push({ role: 'user', content: `Unknown tool "${decision.name}". Return {"action":"final"} or pick a listed tool.` });
      continue;
    }

    options.onEvent?.({ type: 'start', name: tool.name, args: decision.args });
    const result = await tool.execute(decision.args, ctx);
    if (tool.name === 'web_search') webSearches += 1;

    options.onEvent?.({
      type: 'result',
      name: tool.name,
      ok: result.ok,
      summary: result.summary,
      citations: result.citations,
    });

    if (!result.ok && tool.name === 'web_search') {
      messages.push({ role: 'assistant', content: JSON.stringify(decision) });
      messages.push({
        role: 'user',
        content: 'Web search is unavailable. Return {"action":"final"} and answer without web results. Do not call web_search again.',
      });
      continue;
    }

    if (result.citations.length > 0) {
      citations.push(...result.citations);
    }
    notes.push(`[${tool.name}] ${result.summary}\n${result.detail}`);

    messages.push({ role: 'assistant', content: JSON.stringify(decision) });
    messages.push({
      role: 'user',
      content: `Tool ${tool.name} ${result.ok ? 'succeeded' : 'failed'}: ${result.summary}\n\n${result.detail}\n\nIf you have enough, return {"action":"final"}.`,
    });
  }

  const webTool = toolByName.get('web_search');
  if (
    webTool
    && shouldForceWebSearch({
      question: options.question,
      knowledgeMissed,
      webSearchCount: webSearches,
      intent,
    })
  ) {
    const args = { query: buildForcedSearchQuery(options.question, personaName) };
    options.onEvent?.({ type: 'start', name: webTool.name, args });
    const result = await webTool.execute(args, ctx);
    options.onEvent?.({
      type: 'result',
      name: webTool.name,
      ok: result.ok,
      summary: result.summary,
      citations: result.citations,
    });
    if (result.ok) {
      if (result.citations.length > 0) citations.push(...result.citations);
      notes.push(`[${webTool.name}] ${result.summary}\n${result.detail}`);
    }
  }

  return { notes: notes.join('\n\n'), citations };
}
