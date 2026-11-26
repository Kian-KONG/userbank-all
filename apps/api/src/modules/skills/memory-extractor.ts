/**
 * Memory Extraction Skill
 *
 * Extracts structured long-term memories from conversation turns.
 * Pipeline: LLM analyze → parse JSON → store in PostgreSQL (no embeddings).
 */
import { completeJson } from '../chat/llm.client.js';
import type { LLMMessage } from '../chat/types.js';
import { saveMemory, retrieveMemories, type RelevantMemory, type MemoryRow } from '../chat/memory.js';
import { registerSkill, type Skill } from './registry.js';

// ─── Types ───

export interface MemoryExtractInput {
  conversationId: string;
  userMessage: string;
  assistantResponse: string;
  /** Override default prompt */
  prompt?: string;
  /** Override valid types (default: preference, fact, persona, knowledge) */
  validTypes?: string[];
  /** LLM temperature (default 0.1) */
  temperature?: number;
  /** LLM max_tokens (default 2000 for reasoning models) */
  maxTokens?: number;
}

export interface MemoryExtractOutput {
  extracted: { type: string; content: string }[];
  stored: number;
}

export interface MemoryRetrieveInput {
  conversationId: string;
  limit?: number;
}

export interface MemoryRetrieveOutput {
  memories: RelevantMemory[];
}

// ─── Default extraction prompt (configurable) ───

const DEFAULT_PROMPT = `Extract key long-term memories from this conversation turn. Return ONLY a JSON array of objects with "type" and "content" fields.
Types: "preference" (user likes/dislikes), "fact" (important factual information), "persona" (user identity/role), "knowledge" (domain knowledge shared).
If nothing noteworthy, return []. Do NOT include trivial chitchat.

IMPORTANT: Your entire response must be valid JSON array only, no other text.

Example: [{"type":"preference","content":"User prefers concise answers"},{"type":"fact","content":"User is working on a hydrology research paper"}]`;

const DEFAULT_TYPES = ['preference', 'fact', 'persona', 'knowledge'];

// ─── Skills ───

async function extractMemories(input: MemoryExtractInput): Promise<MemoryExtractOutput> {
  const {
    conversationId, userMessage, assistantResponse,
    prompt = DEFAULT_PROMPT,
    validTypes = DEFAULT_TYPES,
    temperature = 0.1,
    maxTokens = 2000,
  } = input;

  const messages: LLMMessage[] = [
    { role: 'system', content: prompt },
    { role: 'user', content: `User: ${userMessage}\nAssistant: ${assistantResponse}` },
  ];

  const data = await completeJson(messages, { temperature, maxTokens });

  const text = data.choices?.[0]?.message?.content
    || data.choices?.[0]?.message?.reasoning_content?.split('```json')?.pop()?.split('```')?.[0]?.trim();

  if (!text) return { extracted: [], stored: 0 };

  const jsonStr = text.replace(/```json\n?/g, '').replace(/```/g, '').trim();
  let extracted: { type: string; content: string }[];
  try {
    extracted = JSON.parse(jsonStr);
  } catch {
    return { extracted: [], stored: 0 };
  }

  let stored = 0;
  const validItems = extracted.filter(item => item.content && item.type);
  if (validItems.length === 0) return { extracted: extracted, stored: 0 };

  for (const item of validItems) {
    const type = validTypes.includes(item.type) ? item.type : 'fact';
    await saveMemory(conversationId, type as MemoryRow['type'], item.content);
    stored++;
  }

  return { extracted, stored };
}

async function retrieve(input: MemoryRetrieveInput): Promise<MemoryRetrieveOutput> {
  const { conversationId, limit = 5 } = input;
  const memories = await retrieveMemories(conversationId, limit);
  return { memories };
}

// ─── Register ───

export const memoryExtractSkill: Skill<MemoryExtractInput, MemoryExtractOutput> = {
  name: 'memory-extractor',
  description: 'Extracts structured long-term memories (preferences, facts, persona) from conversation turns',
  run: extractMemories,
};

export const memoryRetrieveSkill: Skill<MemoryRetrieveInput, MemoryRetrieveOutput> = {
  name: 'memory-retriever',
  description: 'Retrieves recent long-term memories for a conversation',
  run: retrieve,
};

registerSkill(memoryExtractSkill);
registerSkill(memoryRetrieveSkill);
