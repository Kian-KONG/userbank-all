/**
 * RAG Trigger Skill
 *
 * Decides whether to trigger RAG retrieval based on question similarity.
 * Avoids redundant retrieval for follow-up questions on the same topic.
 *
 * Strategies:
 *   - `cosine` (default): Compare current vs previous question embedding
 *   - `always`: Always trigger RAG
 *   - `never`: Never trigger RAG (e.g., for pure conversation mode)
 *   - `llm`: Use LLM to decide (high cost, high accuracy)
 */
import { registerSkill, type Skill } from './registry.js';
import { env } from '../../config/env.js';
import { cosineSimilarity } from '../../utils/index.js';

// ─── Types ───

export interface RAGTriggerInput {
  questionEmbedding: number[];
  previousEmbedding?: number[];
  conversationId?: string;
  questionText?: string;
  strategy?: 'cosine' | 'always' | 'never' | 'llm';
  threshold?: number;
}

export interface RAGTriggerOutput {
  shouldTrigger: boolean;
  reason: string;
  similarity?: number;
}

// ─── Per-conversation state ───

const lastEmbeddingByConversation = new Map<string, number[]>();

// ─── Strategies ───

async function triggerCosine(input: RAGTriggerInput): Promise<RAGTriggerOutput> {
  const threshold = input.threshold ?? 0.85;

  if (!input.questionEmbedding?.length) {
    return { shouldTrigger: true, reason: 'No question embedding available — trigger RAG' };
  }

  const prev = input.previousEmbedding
    ?? (input.conversationId ? lastEmbeddingByConversation.get(input.conversationId) : undefined);

  if (input.conversationId) {
    lastEmbeddingByConversation.set(input.conversationId, input.questionEmbedding);
  }

  if (!prev) {
    return { shouldTrigger: true, reason: 'First question — always trigger RAG' };
  }

  const similarity = cosineSimilarity(input.questionEmbedding, prev);

  if (similarity >= threshold) {
    return {
      shouldTrigger: false,
      reason: `Follow-up question detected (similarity ${similarity.toFixed(3)} >= ${threshold}) — skip RAG to use cached context`,
      similarity,
    };
  }

  return {
    shouldTrigger: true,
    reason: `New topic detected (similarity ${similarity.toFixed(3)} < ${threshold}) — trigger RAG`,
    similarity,
  };
}

async function triggerLLM(input: RAGTriggerInput): Promise<RAGTriggerOutput> {
  if (!input.questionText) {
    return { shouldTrigger: true, reason: 'No previous context — trigger RAG' };
  }

  const response = await fetch(env.LLM_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${env.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.LLM_MODEL,
      messages: [
        {
          role: 'system',
          content: 'Determine if this user question requires searching a knowledge base (RAG) or if it is a follow-up to existing conversation context. Return ONLY "yes" or "no". Follow-ups like "explain more", "what about X", clarifying questions do NOT need RAG. New topics, first questions, or requests for specific facts DO need RAG.',
        },
        { role: 'user', content: input.questionText },
      ],
      temperature: 0,
      max_tokens: 5,
      stream: false,
    }),
  });

  if (!response.ok) return { shouldTrigger: true, reason: 'LLM check failed — default to trigger' };

  const data = await response.json() as any;
  const answer = data?.choices?.[0]?.message?.content?.trim().toLowerCase();

  return {
    shouldTrigger: answer === 'yes',
    reason: `LLM decided: "${answer}"`,
  };
}

// ─── Main handler ───

async function shouldTriggerRAG(input: RAGTriggerInput): Promise<RAGTriggerOutput> {
  const strategy = input.strategy ?? 'cosine';

  switch (strategy) {
    case 'always':
      return { shouldTrigger: true, reason: 'Strategy: always' };
    case 'never':
      return { shouldTrigger: false, reason: 'Strategy: never' };
    case 'llm':
      return triggerLLM(input);
    case 'cosine':
    default:
      return triggerCosine(input);
  }
}

// ─── Register ───

export const ragTriggerSkill: Skill<RAGTriggerInput, RAGTriggerOutput> = {
  name: 'rag-trigger',
  description: 'Decides whether to trigger RAG retrieval (cosine/always/never/llm strategies)',
  run: shouldTriggerRAG,
};

registerSkill(ragTriggerSkill);
