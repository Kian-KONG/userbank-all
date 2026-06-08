import { useTranslation } from 'react-i18next';

export interface EvaluationScoreBarItem {
  label: string;
  score: number;
  maxScore: number;
  weight?: number;
}

interface Props {
  items: EvaluationScoreBarItem[];
}

export function EvaluationScoreBars({ items }: Props) {
  const { t } = useTranslation();

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {items.map((item) => {
        const percent = Math.min(100, Math.max(0, (item.score / item.maxScore) * 100));

        return (
          <div key={item.label} className="rounded-sm border border-border bg-card/40 p-4">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{item.label}</p>
                {item.weight != null && (
                  <p className="text-xs text-muted-foreground">
                    {t('product.dimensionWeight', { value: Math.round(item.weight * 100) })}
                  </p>
                )}
              </div>
              <p className="shrink-0 text-sm font-semibold tabular-nums text-primary">
                {item.score}
                <span className="text-muted-foreground font-normal">/{item.maxScore}</span>
              </p>
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
