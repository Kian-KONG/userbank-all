export interface EvaluationDimension {
  score: number;
  maxScore: number;
  notes: string;
}

export interface ProductEvaluation {
  personaId?: string;
  personaName?: string;
  category?: string;
  firstImpression?: EvaluationDimension;
  willingnessToPay?: EvaluationDimension;
  summary?: string;
  overallScore?: number;
  formula?: string;
  calculation?: string;
}

const DEFAULT_FORMULA = '(First Impression Score * 0.3) + (Willingness to Pay Score * 0.7)';

function readDimension(value: unknown): EvaluationDimension | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.score !== 'number') return undefined;
  return {
    score: record.score,
    maxScore: typeof record.maxScore === 'number' ? record.maxScore : 10,
    notes: typeof record.notes === 'string' ? record.notes : '',
  };
}

function roundScore(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeOverallScore(evaluation: ProductEvaluation): number | undefined {
  const first = evaluation.firstImpression?.score;
  const wtp = evaluation.willingnessToPay?.score;
  if (first == null || wtp == null) {
    return typeof evaluation.overallScore === 'number' ? evaluation.overallScore : undefined;
  }
  return roundScore(first * 0.3 + wtp * 0.7);
}

export function finalizeEvaluation(
  evaluation: ProductEvaluation,
  persona?: { id: string; name: string; context?: unknown },
): ProductEvaluation {
  const context = persona?.context && typeof persona.context === 'object'
    ? persona.context as Record<string, unknown>
    : null;

  const overallScore = computeOverallScore(evaluation);
  const first = evaluation.firstImpression?.score;
  const wtp = evaluation.willingnessToPay?.score;

  return {
    ...evaluation,
    personaId: evaluation.personaId ?? persona?.id,
    personaName: evaluation.personaName ?? persona?.name,
    category: evaluation.category
      ?? (typeof context?.category === 'string' ? context.category : undefined),
    overallScore,
    formula: evaluation.formula ?? DEFAULT_FORMULA,
    calculation: evaluation.calculation
      ?? (first != null && wtp != null && overallScore != null
        ? `(${first} * 0.3) + (${wtp} * 0.7) = ${roundScore(first * 0.3)} + ${roundScore(wtp * 0.7)} = ${overallScore}`
        : undefined),
  };
}

function averageDimension(
  dimensions: Array<EvaluationDimension | undefined>,
): EvaluationDimension | undefined {
  const scored = dimensions.filter((d): d is EvaluationDimension => d?.score != null);
  if (scored.length === 0) return undefined;
  const avg = scored.reduce((sum, d) => sum + d.score, 0) / scored.length;
  return {
    score: roundScore(avg),
    maxScore: scored[0].maxScore ?? 10,
    notes: '',
  };
}

/**
 * Combine per-persona evaluations into a single aggregate evaluation.
 * Averages each dimension across personas and recomputes the overall score.
 */
export function aggregateEvaluations(evaluations: ProductEvaluation[]): ProductEvaluation {
  const firstImpression = averageDimension(evaluations.map((e) => e.firstImpression));
  const willingnessToPay = averageDimension(evaluations.map((e) => e.willingnessToPay));

  const aggregate: ProductEvaluation = {
    firstImpression,
    willingnessToPay,
    summary: '',
  };

  const overallScore = computeOverallScore(aggregate);
  const first = firstImpression?.score;
  const wtp = willingnessToPay?.score;

  return {
    ...aggregate,
    overallScore,
    formula: DEFAULT_FORMULA,
    calculation: first != null && wtp != null && overallScore != null
      ? `(${first} * 0.3) + (${wtp} * 0.7) = ${roundScore(first * 0.3)} + ${roundScore(wtp * 0.7)} = ${overallScore}`
      : undefined,
  };
}

export function parseEvaluationJson(value: unknown): ProductEvaluation | null {
  if (!value || typeof value !== 'object') return null;

  const record = value as Record<string, unknown>;
  const firstImpression = readDimension(record.firstImpression);
  const willingnessToPay = readDimension(record.willingnessToPay);

  if (!firstImpression && !willingnessToPay && typeof record.summary !== 'string') {
    return null;
  }

  return {
    personaId: typeof record.personaId === 'string' ? record.personaId : undefined,
    personaName: typeof record.personaName === 'string' ? record.personaName : undefined,
    category: typeof record.category === 'string' ? record.category : undefined,
    firstImpression,
    willingnessToPay,
    summary: typeof record.summary === 'string' ? record.summary : undefined,
    overallScore: typeof record.overallScore === 'number' ? record.overallScore : undefined,
    formula: typeof record.formula === 'string' ? record.formula : undefined,
    calculation: typeof record.calculation === 'string' ? record.calculation : undefined,
  };
}

export function parseEvaluationFromLlm(fullText: string): {
  outputText: string;
  evaluation: ProductEvaluation | { raw: string };
} {
  const jsonMatch = fullText.match(/```json\s*([\s\S]*?)\s*```/);
  const outputText = jsonMatch ? fullText.replace(/```json[\s\S]*?```/, '').trim() : fullText;

  if (!jsonMatch) {
    return { outputText, evaluation: { raw: fullText } };
  }

  try {
    const parsed = parseEvaluationJson(JSON.parse(jsonMatch[1]));
    if (!parsed) {
      return { outputText, evaluation: { raw: fullText } };
    }
    return { outputText, evaluation: finalizeEvaluation(parsed) };
  } catch {
    return { outputText, evaluation: { raw: fullText } };
  }
}

export const PRODUCT_EVAL_JSON_INSTRUCTION = `Evaluate this product concept. At the end of your response, output a JSON block:
\`\`\`json
{
  "firstImpression": { "score": <0-10>, "maxScore": 10, "notes": "<bullet-point rationale>" },
  "willingnessToPay": { "score": <0-10>, "maxScore": 10, "notes": "<bullet-point rationale; mention likely score drift if asked again>" },
  "summary": "<brief summary>",
  "overallScore": <0-10 one decimal>,
  "formula": "(First Impression Score * 0.3) + (Willingness to Pay Score * 0.7)",
  "calculation": "(<firstImpressionScore> * 0.3) + (<willingnessToPayScore> * 0.7) = <overallScore>"
}
\`\`\``;
