import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { EvaluationScoreBars } from '@/features/product/components/EvaluationScoreBars';
import { EVALUATION_DIMENSIONS } from '@/features/product/lib/evaluation';
import { cn } from '@/lib/utils';
import type { EvaluationResult } from '@/types/product-project';

interface Props {
  evaluation: EvaluationResult;
  fullWidth?: boolean;
}

export function ProductEvaluationPanel({ evaluation, fullWidth = false }: Props) {
  const { t } = useTranslation();

  const scoreItems = useMemo(() => {
    return EVALUATION_DIMENSIONS
      .map(({ key, labelKey, weight }) => {
        const dimension = evaluation[key];
        if (dimension?.score == null) return null;
        return {
          key,
          label: t(labelKey),
          score: dimension.score,
          maxScore: dimension.maxScore ?? 10,
          weight,
          notes: dimension.notes,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item != null);
  }, [evaluation, t]);

  const hasScores = scoreItems.length > 0;

  return (
    <div className={cn('overflow-y-auto scrollbar-none p-6', fullWidth ? 'h-full w-full' : 'w-[58%]')}>
      <h2 className="text-base font-semibold mb-4">{t('product.evaluationResults')}</h2>

      {evaluation.personaName && (
        <p className="mb-4 text-sm text-muted-foreground">
          {evaluation.personaName}
          {evaluation.category ? ` · ${evaluation.category}` : ''}
        </p>
      )}

      {evaluation.overallScore != null && (
        <div className="mb-6 flex items-center gap-4 rounded-sm bg-primary/10 p-4">
          <div className="text-center">
            <span className="text-3xl font-bold text-primary">{evaluation.overallScore}</span>
            <p className="text-xs text-muted-foreground">{t('product.overallScore')} / 10</p>
          </div>
          {evaluation.summary && (
            <p className="text-sm text-muted-foreground">{evaluation.summary}</p>
          )}
        </div>
      )}

      {hasScores && (
        <div className="mb-6">
          <EvaluationScoreBars
            items={scoreItems.map(({ label, score, maxScore, weight }) => ({
              label,
              score,
              maxScore,
              weight,
            }))}
          />
        </div>
      )}

      {evaluation.formula && (
        <p className="mb-4 text-xs text-muted-foreground">
          {evaluation.formula}
          {evaluation.calculation ? ` · ${evaluation.calculation}` : ''}
        </p>
      )}

      {scoreItems.map(({ key, label, notes }) => {
        if (!notes) return null;

        return (
          <div key={key} className="mb-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {label}
            </p>
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">{notes}</p>
          </div>
        );
      })}

      {evaluation.raw && !hasScores && (
        <pre className="rounded-sm bg-muted/40 p-4 text-sm whitespace-pre-wrap text-muted-foreground">
          {evaluation.raw}
        </pre>
      )}
    </div>
  );
}
