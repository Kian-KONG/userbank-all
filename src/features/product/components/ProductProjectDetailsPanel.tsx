import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Table2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { ProductProject } from '@/types/product-project';

const DETAIL_FIELDS: Array<{
  key: keyof Pick<
    ProductProject,
    | 'targetAudience'
    | 'ideaDescription'
    | 'problemStatement'
    | 'valueProposition'
    | 'competitiveLandscape'
    | 'salesModel'
    | 'technicalFactors'
  >;
  labelKey: string;
}> = [
  { key: 'targetAudience', labelKey: 'product.fields.targetAudience' },
  { key: 'ideaDescription', labelKey: 'product.fields.ideaDescription' },
  { key: 'problemStatement', labelKey: 'product.fields.problemStatement' },
  { key: 'valueProposition', labelKey: 'product.fields.valueProposition' },
  { key: 'competitiveLandscape', labelKey: 'product.fields.competitiveLandscape' },
  { key: 'salesModel', labelKey: 'product.fields.salesModel' },
  { key: 'technicalFactors', labelKey: 'product.fields.technicalFactors' },
];

interface Props {
  project: ProductProject;
  hasEvaluation: boolean;
  showCsv: boolean;
  onToggleCsv: () => void;
}

export function ProductProjectDetailsPanel({
  project,
  hasEvaluation,
  showCsv,
  onToggleCsv,
}: Props) {
  const { t } = useTranslation();

  const csvColumns = useMemo(
    () => Object.keys(project.csvData?.[0] ?? {}),
    [project.csvData],
  );

  return (
    <div className={hasEvaluation ? 'w-[42%] overflow-y-auto scrollbar-none border-r border-border p-6' : 'max-w-[640px] w-full p-6'}>
      <div className="mb-6">
        <h1 className="text-[1.25rem] font-bold">{project.name}</h1>
        {project.description && (
          <p className="text-sm text-muted-foreground mt-1">{project.description}</p>
        )}
        <div className="flex items-center gap-2 mt-2">
          <Badge variant={project.status === 'tested' ? 'default' : 'secondary'} className="text-[10px]">
            {project.status === 'tested' ? t('product.tested') : t('product.draft')}
          </Badge>
          {project.csvFilename && (
            <button onClick={onToggleCsv} className="text-xs text-primary hover:underline">
              <Table2 className="h-3 w-3 inline mr-1" />
              {project.csvFilename}
            </button>
          )}
        </div>
      </div>

      {showCsv && project.csvData && (
        <div className="mb-6 overflow-auto max-h-48">
          <h2 className="text-base font-semibold mb-2">{t('product.csvPreview')}</h2>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border">
                {csvColumns.map((column) => (
                  <th key={column} className="text-left px-2 py-1 font-medium text-muted-foreground whitespace-nowrap">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {project.csvData.slice(0, 20).map((row, index) => (
                <tr key={index} className="border-b border-border/50">
                  {csvColumns.map((column) => (
                    <td key={column} className="px-2 py-1 whitespace-nowrap truncate max-w-[150px]">
                      {String(row[column] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="space-y-4">
        {DETAIL_FIELDS.map(({ key, labelKey }) => {
          const value = project[key];
          if (!value) return null;

          return (
            <div key={key}>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                {t(labelKey)}
              </p>
              <p className="text-sm whitespace-pre-wrap">{value}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}