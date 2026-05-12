/**
 * RAG Strategy Selector Skill
 *
 * Auto-decides whether to use traditional RAG (retrieve + rerank)
 * or native RAG (full dump) based on query complexity and knowledge base size.
 */
import { registerSkill, type Skill } from './registry.js';

export interface StrategyInput {
  query: string;
  knowledgeBaseChunkCount: number;
  /** Average chunk length in characters */
  avgChunkLength?: number;
}

export interface StrategyOutput {
  mode: 'retrieval' | 'native';
  reason: string;
  confidence: number;
}

// ─── Heuristics ───

const NATIVE_MAX_CHUNKS = 500;     // Full dump viable up to ~500 chunks
const NATIVE_MAX_TOKENS_EST = 900_000; // Leave room for conversation + memory

function estimateTotalTokens(chunkCount: number, avgChunkLen: number): number {
  return Math.ceil((chunkCount * avgChunkLen) / 3.5);
}

function isComparativeQuery(query: string): boolean {
  const patterns = [
    /\b(compare|contrast|versus|vs\.?|difference between)\b/i,
    /\b(across|throughout|overall|summarize|synthesize)\b/i,
    /\b(all|every|entire|whole|complete)\b/i,
  ];
  return patterns.some(p => p.test(query));
}

async function selectStrategy(input: StrategyInput): Promise<StrategyOutput> {
  const { query, knowledgeBaseChunkCount, avgChunkLength = 400 } = input;
  const estTokens = estimateTotalTokens(knowledgeBaseChunkCount, avgChunkLength);
  const isComparative = isComparativeQuery(query);

  // Native mode preferred when:
  // 1. Knowledge base is small enough to fit in context
  // 2. Query is comparative/synthesis (needs broader context)

  if (knowledgeBaseChunkCount <= NATIVE_MAX_CHUNKS && estTokens <= NATIVE_MAX_TOKENS_EST) {
    if (isComparative) {
      return {
        mode: 'native',
        reason: `Comparative query + small KB (${knowledgeBaseChunkCount} chunks, ~${estTokens} tokens) — full dump enables cross-referencing`,
        confidence: 0.9,
      };
    }
    // Small KB: both work, default to traditional (faster, cheaper)
    return {
      mode: 'retrieval',
      reason: `Small KB (${knowledgeBaseChunkCount} chunks) — traditional retrieval is faster and sufficient`,
      confidence: 0.85,
    };
  }

  // Large KB: must use traditional retrieval
  if (isComparative) {
    return {
      mode: 'retrieval',
      reason: `Comparative query but large KB (${knowledgeBaseChunkCount} chunks, ~${estTokens} tokens) — too large for full dump, using retrieval with top results`,
      confidence: 0.8,
    };
  }

  return {
    mode: 'retrieval',
    reason: `Large KB (${knowledgeBaseChunkCount} chunks) — traditional retrieval required`,
    confidence: 0.95,
  };
}

export const ragStrategySkill: Skill<StrategyInput, StrategyOutput> = {
  name: 'rag-strategy',
  description: 'Auto-selects between traditional RAG and native full-dump RAG based on query and knowledge base size',
  run: selectStrategy,
};

registerSkill(ragStrategySkill);
