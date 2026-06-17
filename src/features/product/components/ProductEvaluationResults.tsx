import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProductEvaluationPanel } from '@/features/product/components/ProductEvaluationPanel';
import { cn } from '@/lib/utils';
import type { EvaluationResult } from '@/types/product-project';

interface Props {
  evaluation: EvaluationResult;
  evaluations?: EvaluationResult[] | null;
}

export function ProductEvaluationResults({ evaluation, evaluations }: Props) {
  const { t } = useTranslation();
  const perPersona = evaluations ?? [];
  const hasMultiple = perPersona.length > 1;
  const [activeIndex, setActiveIndex] = useState(-1);

  if (!hasMultiple) {
    return <ProductEvaluationPanel evaluation={perPersona[0] ?? evaluation} />;
  }

  const tabs = [
    { key: 'average', label: t('product.averageTab'), evaluation },
    ...perPersona.map((item, index) => ({
      key: `persona-${index}`,
      label: item.personaName || `#${index + 1}`,
      evaluation: item,
    })),
  ];

  const active = activeIndex < 0 ? tabs[0] : tabs[activeIndex + 1] ?? tabs[0];

  return (
    <div className="flex w-[58%] flex-col overflow-hidden">
      <div className="flex shrink-0 gap-1 overflow-x-auto scrollbar-none border-b border-border px-6 pt-4">
        {tabs.map((tab, index) => {
          const isActive = index === activeIndex + 1;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveIndex(index - 1)}
              className={cn(
                'whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <ProductEvaluationPanel key={active.key} evaluation={active.evaluation} fullWidth />
      </div>
    </div>
  );
}
