/**
 * Structured context builder with XML anchors for 1M window navigation.
 * Helps LLM efficiently locate and cross-reference sections.
 */
import { getMessages, type BudgetedContext } from './context.js';
import { retrieveMemories, formatMemoriesForContext, type RelevantMemory } from './memory.js';
import type { ChatMessage } from './types.js';

// Rough token estimation
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

const CONTEXT_LIMIT = 1_016_000;

export interface StructuredContext {
  /** Formatted context with XML anchors */
  formatted: string;
  /** Parsed sections for debugging */
  sections: string[];
  /** Total estimated tokens */
  tokens: number;
  /** Whether content was truncated */
  truncated: boolean;
}

// ─── XML anchor builders ───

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
      personas.map((m, i) => `  <item id="profile-${i}">${m.content}</item>`).join('\n')
    ));
  }
  if (prefs.length > 0) {
    parts.push(wrapSection('preferences', {},
      prefs.map((m, i) => `  <item id="pref-${i}">${m.content}</item>`).join('\n')
    ));
  }
  if (facts.length > 0) {
    parts.push(wrapSection('facts', {},
      facts.map((m, i) => `  <item id="fact-${i}">${m.content}</item>`).join('\n')
    ));
  }

  return parts.length > 0
    ? wrapSection('long_term_memory', {}, '\n' + parts.join('\n') + '\n')
    : '';
}

// ─── RAG context section (traditional retrieval) ───

export function formatRAGSection(chunks: string[], docTitle?: string): string {
  if (chunks.length === 0) return '';

  const docAttr = docTitle ? ` title="${escapeAttr(docTitle)}"` : '';
  return wrapSection('knowledge_base', { source: 'retrieval', ...(docTitle ? { title: docTitle } : {}) },
    chunks.map((c, i) =>
      wrapSection('chunk', { index: String(i) },
        `  ${c.trim()}`
      )
    ).join('\n')
  );
}

// ─── Native RAG section (full dump, no retrieval) ───

export interface NativeRAGChunk {
  documentId: string;
  filename: string;
  content: string;
  index: number;
}

export function formatNativeRAGSection(allChunks: NativeRAGChunk[], tokenBudget: number): { section: string; included: number; total: number } {
  if (allChunks.length === 0) return { section: '', included: 0, total: 0 };

  // Group by document
  const byDoc = new Map<string, { filename: string; chunks: { index: number; content: string }[] }>();
  for (const c of allChunks) {
    if (!byDoc.has(c.documentId)) {
      byDoc.set(c.documentId, { filename: c.filename, chunks: [] });
    }
    byDoc.get(c.documentId)!.chunks.push({ index: c.index, content: c.content });
  }

  let docSections = '';
  let usedTokens = 0;
  let included = 0;
  const total = allChunks.length;

  for (const [docId, { filename, chunks }] of byDoc) {
    const header = `\n<document id="${escapeAttr(docId)}" title="${escapeAttr(filename)}" chunks="${chunks.length}">\n`;
    usedTokens += estimateTokens(header);
    if (usedTokens >= tokenBudget) break;

    let chunkContent = '';
    let docChunksIncluded = 0;
    for (const c of chunks) {
      const chunkXml = `  <chunk index="${c.index}">${c.content.trim()}</chunk>\n`;
      const chunkTokens = estimateTokens(chunkXml);
      if (usedTokens + chunkTokens > tokenBudget) break;
      chunkContent += chunkXml;
      usedTokens += chunkTokens;
      docChunksIncluded++;
      included++;
    }

    if (docChunksIncluded > 0) {
      docSections += header + chunkContent + '</document>\n';
    }
  }

  const section = docSections
    ? wrapSection('knowledge_base', { source: 'full', mode: 'native' }, '\n' + docSections)
    : '';

  return { section, included, total };
}

// ─── Conversation history section ───

export function formatConversationSection(history: ChatMessage[]): string {
  if (history.length === 0) return '';

  let turnIndex = 0;
  const turns = history.map(msg => {
    const isUser = msg.role === 'user';
    const turn = isUser ? ++turnIndex : turnIndex;
    const attrs: Record<string, string> = { role: msg.role };
    if (isUser) attrs.turn = String(turn);
    const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
    return wrapSection('message', attrs, `  ${escapeAttr(content)}`);
  });

  return wrapSection('conversation_history', { turns: String(turnIndex) },
    '\n' + turns.join('\n') + '\n'
  );
}

// ─── Master context assembler ───

export interface BuildStructuredContextOptions {
  conversationId: string;
  incomingMessages: ChatMessage[];
  ragChunks?: string[];
  nativeRAGChunks?: NativeRAGChunk[];
  questionEmbedding?: number[];
  personaPrompt?: string;
}

export async function buildStructuredContext(
  options: BuildStructuredContextOptions,
): Promise<StructuredContext> {
  const { conversationId, incomingMessages, ragChunks, nativeRAGChunks, questionEmbedding, personaPrompt } = options;

  const sections: string[] = [];
  let totalTokens = 0;
  let truncated = false;

  // Track remaining budget
  const remaining = () => CONTEXT_LIMIT - totalTokens;

  // 1. Persona (highest priority)
  if (personaPrompt) {
    const section = wrapSection('persona', {}, personaPrompt);
    const t = estimateTokens(section);
    if (t <= remaining()) { sections.push(section); totalTokens += t; }
  }

  // 2. Long-term memories
  if (questionEmbedding) {
    const memories = await retrieveMemories(questionEmbedding, 5);
    const section = formatMemorySection(memories);
    const t = estimateTokens(section);
    if (section && t <= remaining()) { sections.push(section); totalTokens += t; }
  }

  // 3. Knowledge base — native mode takes priority if provided
  if (nativeRAGChunks && nativeRAGChunks.length > 0) {
    const nativeBudget = Math.floor(remaining() * 0.7); // reserve 30% for conversation
    const { section, included, total } = formatNativeRAGSection(nativeRAGChunks, nativeBudget);
    if (section) {
      sections.push(section);
      totalTokens += estimateTokens(section);
      if (included < total) truncated = true;
    }
  } else if (ragChunks && ragChunks.length > 0) {
    // Traditional RAG retrieval
    const section = formatRAGSection(ragChunks);
    const t = estimateTokens(section);
    if (section && t <= remaining()) { sections.push(section); totalTokens += t; }
  }

  // 4. Conversation history
  const history = await getMessages(conversationId);
  const allMessages = [
    ...history.map(m => ({ role: m.role as ChatMessage['role'], content: m.content })),
    ...incomingMessages,
  ];
  const convSection = formatConversationSection(allMessages);
  const convTokens = estimateTokens(convSection);

  if (convTokens <= remaining()) {
    sections.push(convSection);
  } else {
    // Truncate conversation from oldest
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
        }).join('\n')
      ));
    }
  }

  // Assemble
  const formatted = sections.map((s, i) => {
    const delim = i === 0 ? '' : '\n\n';
    return delim + s;
  }).join('');

  // Add root wrapper with anchor index
  const anchorIndex = sections.map((_, i) => {
    const tag = getSectionTag(sections[i]);
    const meta = extractAnchorMeta(sections[i], tag);
    return `  <anchor section="${i}" tag="${tag}"${meta} />`;
  }).join('\n');

  const final = wrapSection('context', { tokens: String(totalTokens) },
    `<anchors>\n${anchorIndex}\n</anchors>\n` + formatted
  );

  return { formatted: final, sections, tokens: totalTokens, truncated };
}

function getSectionTag(section: string): string {
  const match = section.match(/^<(\w+)/);
  return match ? match[1] : 'unknown';
}

function extractAnchorMeta(section: string, tag: string): string {
  if (tag === 'knowledge_base') {
    // Extract document IDs and chunk counts for quick reference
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

// ─── Simplified non-structured format (for LLM that doesn't need XML) ───

export function buildFlatContext(options: {
  memories: RelevantMemory[];
  ragChunks?: string[];
  personaPrompt?: string;
}): string {
  const parts: string[] = [];

  if (options.personaPrompt) {
    parts.push(`## Persona\n${options.personaPrompt}`);
  }

  const memStr = formatMemoriesForContext(options.memories);
  if (memStr) {
    parts.push(`## Long-term Memory\n${memStr}`);
  }

  if (options.ragChunks && options.ragChunks.length > 0) {
    parts.push(`## Knowledge Base (RAG)\n${options.ragChunks.map((c, i) => `[${i}] ${c.trim()}`).join('\n\n')}`);
  }

  return parts.join('\n\n---\n\n');
}
