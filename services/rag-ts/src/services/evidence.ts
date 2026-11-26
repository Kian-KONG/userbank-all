import type { SearchResult } from '../core/types.js';

export const GROUNDED_QUALITY_MIN = 0.5;

export type EvidenceLabel = 'abstain' | 'low_evidence' | 'grounded';

export function qualityScore(hit: SearchResult): number | null {
  if (hit.reranked) return typeof hit.score === 'number' ? hit.score : null;
  return typeof hit.dense_score === 'number' ? hit.dense_score : null;
}

export function classifyEvidence(results: SearchResult[]): EvidenceLabel {
  if (!results.length) return 'abstain';
  const qualities = results
    .map(qualityScore)
    .filter((value): value is number => value !== null);
  const maxQuality = qualities.length ? Math.max(...qualities) : 0;
  return results.length >= 2 && maxQuality >= GROUNDED_QUALITY_MIN
    ? 'grounded'
    : 'low_evidence';
}
