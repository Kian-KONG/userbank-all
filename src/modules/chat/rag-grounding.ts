export type RagEvidence = 'grounded' | 'low_evidence' | 'abstain';

export const KNOWLEDGE_GROUNDING_PROMPT = [
  'Facts about documents, surveys, products, or numbers may only come from <knowledge_base> and <survey_table>.',
  'If those sections are missing, marked evidence="abstain", or do not contain the answer, say you do not know.',
  'Do not invent percentages, quotes, document titles, or sources.',
  'You may still stay in character for greetings and identity using <persona> and <long_term_memory>; those are not sources for document facts.',
].join(' ');

const EVIDENCE_EXTRA: Record<RagEvidence, string> = {
  abstain:
    'This turn has no retrieved knowledge that passed the evidence gate. For document or survey questions, say you do not know.',
  low_evidence:
    'Retrieved evidence is thin. Prefer a cautious answer and say when the documents do not clearly support a claim.',
  grounded:
    'Prefer claims that are directly supported by the retrieved passages or survey table.',
};

export function knowledgePromptForEvidence(evidence: RagEvidence): string {
  return `${KNOWLEDGE_GROUNDING_PROMPT} ${EVIDENCE_EXTRA[evidence]}`;
}

export function classifyRagEvidence(input: {
  chunkCount: number;
  hasSurveyTable?: boolean;
  retrieveEvidence?: RagEvidence | string | null;
}): RagEvidence {
  if (input.hasSurveyTable) return 'grounded';
  if (input.chunkCount <= 0) return 'abstain';
  if (input.retrieveEvidence === 'grounded' || input.retrieveEvidence === 'low_evidence') {
    return input.retrieveEvidence;
  }
  if (input.chunkCount === 1) return 'low_evidence';
  return 'grounded';
}

export function attachEvidenceToCitations<T extends { evidence?: RagEvidence }>(
  citations: T[],
  evidence: RagEvidence,
): Array<T & { evidence: RagEvidence }> {
  return citations.map((citation) => ({ ...citation, evidence }));
}
