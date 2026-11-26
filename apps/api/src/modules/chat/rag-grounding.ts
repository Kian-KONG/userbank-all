export type RagEvidence = 'grounded' | 'low_evidence' | 'abstain';

const QUALITY_GROUNDED_MIN = 0.5;

/** Minimal score fields used to classify retrieve evidence. */
export interface EvidenceScoreChunk {
  score: number;
  denseScore?: number;
  scoreKind?: string;
  reranked?: boolean;
}

export const KNOWLEDGE_GROUNDING_PROMPT = [
  'Valid sources are <knowledge_base>, <survey_table>, <persona_knowledge> (persona uploaded files), and <tool_results> (web search).',
  'Facts about organization documents, surveys, or the knowledge library may only come from <knowledge_base>, <survey_table>, and <persona_knowledge>.',
  'If those sections are missing, marked evidence="abstain", or do not contain the answer, do not invent document or survey facts; say you do not know those.',
  '<tool_results> is a valid source for public web facts. When you use it, say the information comes from web search and cite the URL. Do not invent web facts that are not in <tool_results>.',
  'Every number, percentage, price, date, sample size, or statistic must appear verbatim in a valid source. If it is not there, say you do not know. Do not paraphrase numbers.',
  'Do not invent percentages, quotes, document titles, or sources.',
  'You may still stay in character for greetings and identity using <persona> and <long_term_memory>; those are not sources for organization documents or survey facts.',
].join(' ');

const EVIDENCE_EXTRA: Record<RagEvidence, string> = {
  abstain:
    'This turn has no knowledge_base hits. Do not state document or survey facts or numbers from memory. If <tool_results> has web search hits, treat them as a valid source, answer from them, and say it is from web search. If <tool_results> is also empty, say you do not know.',
  low_evidence:
    'Retrieved evidence is thin. Prefer a cautious answer and say when the documents do not clearly support a claim.',
  grounded:
    'Prefer claims that are directly supported by the retrieved passages, survey table, or persona uploaded files.',
};

export function knowledgePromptForEvidence(evidence: RagEvidence): string {
  return `${KNOWLEDGE_GROUNDING_PROMPT} ${EVIDENCE_EXTRA[evidence]}`;
}

/** Quality score: rerank `score` when reranked, else dense cosine. Ignore RRF. */
export function chunkQualityScore(chunk: EvidenceScoreChunk): number {
  if (chunk.reranked || chunk.scoreKind === 'rerank') {
    const score = Number(chunk.score);
    return Number.isFinite(score) ? score : 0;
  }
  const dense = Number(chunk.denseScore);
  if (Number.isFinite(dense)) return dense;
  if (chunk.scoreKind === 'rrf') return 0;
  const score = Number(chunk.score);
  return Number.isFinite(score) ? score : 0;
}

export function evidenceFromChunks(chunks: EvidenceScoreChunk[]): RagEvidence {
  if (chunks.length <= 0) return 'abstain';
  if (chunks.length === 1) return 'low_evidence';
  const maxQuality = Math.max(...chunks.map(chunkQualityScore));
  return maxQuality >= QUALITY_GROUNDED_MIN ? 'grounded' : 'low_evidence';
}

export function classifyRagEvidence(input: {
  chunkCount: number;
  hasSurveyTable?: boolean;
  retrieveEvidence?: RagEvidence | string | null;
  chunks?: EvidenceScoreChunk[];
}): RagEvidence {
  if (input.hasSurveyTable) return 'grounded';
  const chunks = input.chunks;
  const count = chunks?.length ?? input.chunkCount;
  if (count <= 0) return 'abstain';
  if (chunks) return evidenceFromChunks(chunks);
  if (input.retrieveEvidence === 'grounded' || input.retrieveEvidence === 'low_evidence') {
    return input.retrieveEvidence;
  }
  return 'low_evidence';
}

export function attachEvidenceToCitations<T extends { evidence?: RagEvidence }>(
  citations: T[],
  evidence: RagEvidence,
): Array<T & { evidence: RagEvidence }> {
  return citations.map((citation) => ({ ...citation, evidence }));
}
