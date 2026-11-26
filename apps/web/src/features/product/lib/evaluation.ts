import type { EvaluationResult, ProductProject } from '@/types/product-project';

export function getProjectOverallScore(project: ProductProject): number | null {
  return project.evaluation?.overallScore ?? null;
}

export function hasDisplayableEvaluation(
  evaluation: EvaluationResult | null | undefined,
): boolean {
  if (!evaluation) return false;

  return Boolean(
    evaluation.raw
    || evaluation.summary
    || evaluation.overallScore != null
    || evaluation.firstImpression?.score != null
    || evaluation.willingnessToPay?.score != null,
  );
}

export const EVALUATION_DIMENSIONS = [
  { key: 'firstImpression' as const, labelKey: 'product.dimensions.firstImpression', weight: 0.3 },
  { key: 'willingnessToPay' as const, labelKey: 'product.dimensions.wtp', weight: 0.7 },
] as const;
