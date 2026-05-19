/**
 * Memory Extraction Skill
 *
 * Extracts structured long-term memories from conversation turns.
 * Pipeline: LLM analyze → parse JSON → embed → store in PostgreSQL.
 *
 * Configurable: prompt template, memory types, LLM parameters, similarity threshold.
 */
import { env } from '../../config/env.js';
import { embed } from '../indexing/embedding.client.js';
import { saveMemory, retrieveMemories, type RelevantMemory } from '../chat/memory.js';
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
  /** Whether to embed extracted memories (default true) */
  embedMemories?: boolean;
}

export interface MemoryExtractOutput {
  extracted: { type: string; content: string }[];
  stored: number;
}

export interface MemoryRetrieveInput {
  questionEmbedding: number[];
  limit?: number;
  similarityThreshold?: number;
}

export interface MemoryRetrieveOutput {
  memories: RelevantMemory[];
  queryTokens: number;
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
    embedMemories = true,
  } = input;

  const response = await fetch(env.LLM_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.LLM_MODEL,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: `User: ${userMessage}\nAssistant: ${assistantResponse}` },
      ],
      temperature,
      max_tokens: maxTokens,
      stream: false,
    }),
  });

  if (!response.ok) throw new Error(`Memory extraction LLM error: ${response.status}`);

  const data = await response.json() as any;
  const text = data?.choices?.[0]?.message?.content
    || data?.choices?.[0]?.message?.reasoning_content?.split('```json')?.pop()?.split('```')?.[0]?.trim();

  if (!text) return { extracted: [], stored: 0 };

  const jsonStr = text.replace(/```json\n?/g, '').replace(/```/g, '').trim();
  const extracted = JSON.parse(jsonStr) as { type: string; content: string }[];

  let stored = 0;
  const validItems = extracted.filter(item => item.content && item.type);
  if (validItems.length === 0) return { extracted, stored: 0 };

  const embeddings = embedMemories
    ? await embed(validItems.map(item => item.content))
    : undefined;

  for (let i = 0; i < validItems.length; i++) {
    const item = validItems[i];
    const type = validTypes.includes(item.type) ? item.type : 'fact';
    await saveMemory(conversationId, type as any, item.content, embeddings?.[i]);
    stored++;
  }

  return { extracted, stored };
}

async function retrieve(input: MemoryRetrieveInput): Promise<MemoryRetrieveOutput> {
  const {
    questionEmbedding,
    limit = 5,
    similarityThreshold = 0.5,
  } = input;

  // Override the default threshold by temporarily injecting it
  const memories = await retrieveMemories(questionEmbedding, limit);

  // Filter by configurable threshold (the built-in function hardcodes 0.5)
  const filtered = memories.filter(m => m.score >= similarityThreshold);

  return {
    memories: filtered.slice(0, limit),
    queryTokens: 0,
  };
}

// ─── Register ───

export const memoryExtractSkill: Skill<MemoryExtractInput, MemoryExtractOutput> = {
  name: 'memory-extractor',
  description: 'Extracts structured long-term memories (preferences, facts, persona) from conversation turns',
  run: extractMemories,
};

export const memoryRetrieveSkill: Skill<MemoryRetrieveInput, MemoryRetrieveOutput> = {
  name: 'memory-retriever',
  description: 'Retrieves relevant long-term memories by embedding similarity',
  run: retrieve,
};

registerSkill(memoryExtractSkill);
registerSkill(memoryRetrieveSkill);
