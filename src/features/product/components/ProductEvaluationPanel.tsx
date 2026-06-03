import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { EvaluationRadar } from '@/features/product/components/EvaluationRadar';
import type { EvaluationResult } from '@/types/product-project';

const DIMENSION_KEYS = [
  'willingness_to_pay',
  'strategic_fit',
  'feasibility',
] as const;

interface Props {
  evaluation: EvaluationResult;
}

export function ProductEvaluationPanel({ evaluation }: Props) {
  const { t } = useTranslation();

  const dimDisplay = {
    willingness_to_pay: t('product.dimensions.wtp'),
    strategic_fit: t('product.dimensions.strategicFit'),
    feasibility: t('product.dimensions.feasibility'),
  } as const;

  const radarData = useMemo(() => {
    if (!evaluation.scores) return null;

    return DIMENSION_KEYS
      .filter((key) => evaluation.scores?.[key] != null)
      .map((key) => ({
        dimension: dimDisplay[key],
        score: evaluation.scores?.[key] as number,
      }));
  }, [dimDisplay, evaluation.scores]);

  return (
    <div className="w-[58%] overflow-y-auto scrollbar-none p-6">
      <h2 className="text-base font-semibold mb-4">{t('product.evaluationResults')}</h2>

      {radarData && radarData.length > 0 && (
        <div className="mb-6">
          <EvaluationRadar data={radarData} />
        </div>
      )}

      {evaluation.overall != null && (
        <div className="flex items-center gap-4 mb-6 p-4 rounded-sm bg-primary/10">
          <div className="text-center">
            <span className="text-3xl font-bold text-primary">{Math.round(evaluation.overall)}</span>
            <p className="text-xs text-muted-foreground">{t('product.overallScore')}</p>
          </div>
          {evaluation.summary && (
            <p className="text-sm text-muted-foreground">{evaluation.summary}</p>
          )}
        </div>
      )}

      {evaluation.raw && !evaluation.scores && (
        <pre className="text-sm whitespace-pre-wrap text-muted-foreground bg-muted/40 p-4 rounded-sm">
          {evaluation.raw}
        </pre>
      )}
    </div>
  );
}