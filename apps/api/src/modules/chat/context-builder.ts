/**
 * Structured context builder with XML anchors for 1M window navigation.
 * Helps LLM efficiently locate and cross-reference sections.
 */
import { getMessages, type MessageRow } from './context.js';
import { retrieveMemories, type RelevantMemory } from './memory.js';
import type { ChatMessage } from './types.js';
import { CONTEXT_LIMIT, estimateTokens } from '../../utils/index.js';
import type { RagEvidence } from './rag-grounding.js';

export interface StructuredContext {
  formatted: string;
  sections: string[];
  tokens: number;
  truncated: boolean;
}

export interface NativeRAGChunk {
  documentId: string;
  filename: string;
  content: string;
  chunkIndex: number;
  sourcePageNumber?: number | null;
  /** @deprecated Use chunkIndex */
  pageNumber?: number;
}

export interface ContextHistoryMessage extends ChatMessage {
  speaker?: string;
}

export interface BuildStructuredContextOptions {
  conversationId?: string;
  incomingMessages: ChatMessage[];
  /**
   * The current user turn was already persisted before context building.
   * Pass its row id so that exact history row is excluded and the question is
   * not injected twice (it is still sent as the final incoming message).
   */
  currentUserMessageId?: string;
  /** Preloaded history rows (tests / callers that already fetched messages). */
  historyMessages?: MessageRow[];
  /** Preloaded long-term memories; skips the DB lookup when provided. */
  memories?: RelevantMemory[];
  ragChunks?: string[];
  ragEvidence?: RagEvidence;
  ragAttempted?: boolean;
  nativeRAGChunks?: NativeRAGChunk[];
  personaPrompt?: string;
  personaNames?: Record<string, string>;
  surveyTable?: string;
}

// ─── XML helpers ───

function wrapSection(tag: string, attrs: Record<string, string>, content: string): string {
  const attrStr = Object.entries(attrs)
    .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
    .join('');
  return `<${tag}${attrStr}>\n${content}\n</${tag}>`;
}

function escapeAttr(s: string): string {
  return s.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ─── Long-term memory section ───

export function formatMemorySection(memories: RelevantMemory[]): string {
  if (memories.length === 0) return '';
  const prefs = memories.filter(m => m.type === 'preference');
  const facts = memories.filter(m => m.type === 'fact' || m.type === 'knowledge');
  const personas = memories.filter(m => m.type === 'persona');
  const parts: string[] = [];
  if (personas.length > 0) {
    parts.push(wrapSection('profile', {},
      personas.map((m, i) => `  <item id="profile-${i}">${m.content}</item>`).join('\n')));
  }
  if (prefs.length > 0) {
    parts.push(wrapSection('preferences', {},
      prefs.map((m, i) => `  <item id="pref-${i}">${m.content}</item>`).join('\n')));
  }
  if (facts.length > 0) {
    parts.push(wrapSection('facts', {},
      facts.map((m, i) => `  <item id="fact-${i}">${m.content}</item>`).join('\n')));
  }
  return parts.length > 0
    ? wrapSection('long_term_memory', {}, '\n' + parts.join('\n') + '\n')
    : '';
}

// ─── RAG context section ───

export function formatRAGSection(
  chunks: string[],
  options?: { docTitle?: string; evidence?: RagEvidence },
): string {
  const evidence = options?.evidence;
  const attrs: Record<string, string> = { source: 'retrieval' };
  if (options?.docTitle) attrs.title = options.docTitle;
  if (evidence) attrs.evidence = evidence;
  if (chunks.length === 0) {
    if (!evidence) return '';
    return wrapSection(
      'knowledge_base',
      attrs,
      '  No retrieved passages passed the evidence gate.',
    );
  }
  return wrapSection('knowledge_base', attrs,
    chunks.map((c, i) => wrapSection('chunk', { index: String(i + 1) }, `  ${c.trim()}`)).join('\n'));
}

export function formatSurveyTableSection(tableXml: string): string {
  const content = tableXml.trim();
  if (!content) return '';
  return content.startsWith('<survey_table')
    ? content
    : wrapSection('survey_table', { source: 'sql' }, `  ${content}`);
}

export function formatSurveyTable(result: {
  sql: string;
  columns: string[];
  rows: unknown[][];
}, tableKind: 'survey' | 'generic' = 'survey'): string {
  if (result.columns.length === 0) {
    return wrapSection(
      'survey_table',
      { source: 'sql', empty: 'true', kind: tableKind },
      tableKind === 'generic'
        ? '  No matching spreadsheet rows. Do not invent numbers.'
        : '  No matching survey rows. Do not invent percentages.',
    );
  }
  const header = result.columns.join('\t');
  const body = result.rows.map((row) => row.map(formatSurveyCell).join('\t')).join('\n');
  const note = tableKind === 'generic'
    ? 'Values come from the spreadsheet table. Do not invent numbers.'
    : 'metric pct is a 0-1 column share — report as percent (value × 100). cluster empty/NULL is the country total. skip option Total/Base n unless asked.';
  return wrapSection(
    'survey_table',
    { source: 'sql', sql: result.sql.slice(0, 500), note, kind: tableKind },
    `  ${header}\n${body}`,
  );
}

function formatSurveyCell(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
  }
  return String(value);
}

// ─── Native RAG section ───

export function formatNativeRAGSection(allChunks: NativeRAGChunk[], tokenBudget: number): { section: string; included: number; total: number } {
  if (allChunks.length === 0) return { section: '', included: 0, total: 0 };
  const byDoc = new Map<string, { filename: string; chunks: { pageNumber: number; content: string }[] }>();
  for (const c of allChunks) {
    if (!byDoc.has(c.documentId)) byDoc.set(c.documentId, { filename: c.filename, chunks: [] });
    const chunkIndex = c.chunkIndex ?? c.pageNumber ?? 0;
    const pageLabel = c.sourcePageNumber ?? chunkIndex;
    byDoc.get(c.documentId)!.chunks.push({ pageNumber: pageLabel, content: c.content });
  }
  let docSections = '', usedTokens = 0, included = 0;
  const total = allChunks.length;
  for (const [docId, { filename, chunks }] of byDoc) {
    const header = `\n<document id="${escapeAttr(docId)}" title="${escapeAttr(filename)}" chunks="${chunks.length}">\n`;
    usedTokens += estimateTokens(header);
    if (usedTokens >= tokenBudget) break;
    let chunkContent = '', docChunksIncluded = 0;
    for (const c of chunks) {
      const chunkXml = `  <chunk page="${c.pageNumber}">${c.content.trim()}</chunk>\n`;
      const chunkTokens = estimateTokens(chunkXml);
      if (usedTokens + chunkTokens > tokenBudget) break;
      chunkContent += chunkXml;
      usedTokens += chunkTokens;
      docChunksIncluded++;
      included++;
    }
    if (docChunksIncluded > 0) docSections += header + chunkContent + '</document>\n';
  }
  const section = docSections
    ? wrapSection('knowledge_base', { source: 'full', mode: 'native' }, '\n' + docSections)
    : '';
  return { section, included, total };
}

// ─── Conversation history section ───

export function formatConversationSection(history: ContextHistoryMessage[]): string {
  if (history.length === 0) return '';
  let turnIndex = 0;
  const turns = history.map(msg => {
    const isUser = msg.role === 'user';
    const turn = isUser ? ++turnIndex : turnIndex;
    const attrs: Record<string, string> = { role: msg.role };
    if (isUser) attrs.turn = String(turn);
    if (!isUser && msg.speaker) attrs.speaker = msg.speaker;
    const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
    return wrapSection('message', attrs, `  ${escapeAttr(content)}`);
  });
  return wrapSection('conversation_history', { turns: String(turnIndex) }, '\n' + turns.join('\n') + '\n');
}

// ─── Master context assembler ───

export async function buildStructuredContext(options: BuildStructuredContextOptions): Promise<StructuredContext> {
  const {
    conversationId,
    currentUserMessageId,
    historyMessages,
    memories: preloadedMemories,
    ragChunks,
    ragEvidence,
    ragAttempted,
    nativeRAGChunks,
    personaPrompt,
    personaNames,
    surveyTable,
  } = options;
  const sections: string[] = [];
  let totalTokens = 0;
  let truncated = false;
  const remaining = () => CONTEXT_LIMIT - totalTokens;

  // 1. Persona
  if (personaPrompt) {
    const section = wrapSection('persona', {}, personaPrompt);
    const t = estimateTokens(section);
    if (t <= remaining()) { sections.push(section); totalTokens += t; }
  }

  // 2. Long-term memories (recent, no embedding similarity)
  if (conversationId) {
    const memories = preloadedMemories ?? await retrieveMemories(conversationId, 5);
    const section = formatMemorySection(memories);
    const t = estimateTokens(section);
    if (section && t <= remaining()) { sections.push(section); totalTokens += t; }
  }

  // 3. Knowledge base
  if (nativeRAGChunks && nativeRAGChunks.length > 0) {
    const nativeBudget = Math.floor(remaining() * 0.7);
    const { section, included, total } = formatNativeRAGSection(nativeRAGChunks, nativeBudget);
    if (section) {
      sections.push(section);
      totalTokens += estimateTokens(section);
      if (included < total) truncated = true;
    }
  } else if ((ragChunks && ragChunks.length > 0) || ragAttempted) {
    const section = formatRAGSection(ragChunks ?? [], { evidence: ragEvidence });
    const t = estimateTokens(section);
    if (section && t <= remaining()) { sections.push(section); totalTokens += t; }
  }

  if (surveyTable) {
    const section = formatSurveyTableSection(surveyTable);
    const t = estimateTokens(section);
    if (section && t <= remaining()) { sections.push(section); totalTokens += t; }
  }

  // 4. Conversation history (DB only; skipped for unsaved new conversations)
  if (conversationId) {
    const history = historyMessages ?? await getMessages(conversationId);
    const historyRows: MessageRow[] = history.filter(m => {
      if (m.role !== 'user' && m.role !== 'assistant') return false;
      // The current user turn may already be persisted; drop that exact row
      // so the question appears only once in the prompt.
      return m.id !== currentUserMessageId;
    });
    const allMessages: ContextHistoryMessage[] = historyRows
      .map(m => ({
        role: m.role as ChatMessage['role'],
        content: m.content,
        speaker: m.personaId && personaNames?.[m.personaId] ? personaNames[m.personaId] : undefined,
      }));
    const convSection = formatConversationSection(allMessages);
    const convTokens = estimateTokens(convSection);
    if (convTokens <= remaining()) {
      sections.push(convSection);
    } else {
      truncated = true;
      const truncatedMessages: ChatMessage[] = [];
      let used = 0;
      for (let i = allMessages.length - 1; i >= 0; i--) {
        const m = allMessages[i];
        const mt = estimateTokens(typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
        if (used + mt > remaining()) break;
        truncatedMessages.unshift(m);
        used += mt;
      }
      if (truncatedMessages.length > 0) {
        sections.push(wrapSection('conversation_history', { truncated: 'true' },
          truncatedMessages.map(m => {
            const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
            return `  <message role="${m.role}">${escapeAttr(content)}</message>`;
          }).join('\n')));
      }
    }
  }

  // Assemble with anchors
  const formatted = sections.map((s, i) => (i === 0 ? '' : '\n\n') + s).join('');
  const anchorIndex = sections.map((_, i) => {
    const tag = getSectionTag(sections[i]);
    const meta = extractAnchorMeta(sections[i], tag);
    return `  <anchor section="${i}" tag="${tag}"${meta} />`;
  }).join('\n');

  const final = wrapSection('context', { tokens: String(totalTokens) },
    `<anchors>\n${anchorIndex}\n</anchors>\n` + formatted);

  return { formatted: final, sections, tokens: totalTokens, truncated };
}

function getSectionTag(section: string): string {
  const match = section.match(/^<(\w+)/);
  return match ? match[1] : 'unknown';
}

function extractAnchorMeta(section: string, tag: string): string {
  if (tag === 'knowledge_base') {
    const docMatches = section.match(/<document\s+id="([^"]+)"\s+title="([^"]+)"\s+chunks="(\d+)"/g);
    if (docMatches) {
      const docs = docMatches.map(m => {
        const id = m.match(/id="([^"]+)"/)?.[1]?.slice(0, 8) ?? '?';
        const title = m.match(/title="([^"]+)"/)?.[1] ?? '?';
        const chunks = m.match(/chunks="(\d+)"/)?.[1] ?? '?';
        return `${id}(${title}, ${chunks}chunks)`;
      });
      return ` docs="${docs.join('; ')}"`;
    }
  }
  if (tag === 'conversation_history') {
    const turns = section.match(/turns="(\d+)"/)?.[1];
    if (turns) return ` turns="${turns}"`;
  }
  return '';
}
