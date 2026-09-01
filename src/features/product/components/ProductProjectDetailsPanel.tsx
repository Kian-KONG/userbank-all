import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Table2, Pencil, Check, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { PageTitle } from '@/components/PageChrome';
import type { ProductProject } from '@/types/product-project';

const DETAIL_FIELDS: Array<{
  key: keyof Pick<
    ProductProject,
    | 'problemStatement'
    | 'valueProposition'
    | 'competitiveLandscape'
    | 'salesModel'
    | 'technicalFactors'
  >;
  labelKey: string;
}> = [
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
  editing?: boolean;
  editData?: Record<string, string> | null;
  onEditChange?: (key: string, value: string) => void;
  onStartEdit?: () => void;
  onSave?: () => void;
  onCancelEdit?: () => void;
  saving?: boolean;
}

function DetailField({
  label,
  value,
  editing,
  editValue,
  onChange,
}: {
  label: string;
  value: string | undefined;
  editing?: boolean;
  editValue?: string;
  onChange?: (value: string) => void;
}) {
  if (!editing && !value) return null;

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
        {label}
      </p>
      {editing ? (
        <textarea
          value={editValue ?? ''}
          onChange={e => onChange?.(e.target.value)}
          rows={3}
          className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y"
        />
      ) : (
        <p className="text-sm whitespace-pre-wrap">{value}</p>
      )}
    </div>
  );
}

export function ProductProjectDetailsPanel({
  project,
  hasEvaluation,
  showCsv,
  onToggleCsv,
  editing,
  editData,
  onEditChange,
  onStartEdit,
  onSave,
  onCancelEdit,
  saving,
}: Props) {
  const { t } = useTranslation();

  const csvColumns = useMemo(
    () => Object.keys(project.csvData?.[0] ?? {}),
    [project.csvData],
  );

  const nameValue = editing && editData?.name !== undefined ? editData.name : project.name;
  const descriptionValue = editing && editData?.description !== undefined ? editData.description : (project.description || undefined);

  return (
    <div className={hasEvaluation ? 'w-[42%] overflow-y-auto scrollbar-none border-r border-border p-6' : 'max-w-[640px] w-full p-6'}>
      <div className="mb-6">
        {editing ? (
          <Input
            value={nameValue}
            onChange={e => onEditChange?.('name', e.target.value)}
            className="text-[20px] font-bold h-auto py-1 px-2 -mx-2 mb-1"
          />
        ) : (
          <PageTitle>{project.name}</PageTitle>
        )}
        {editing ? (
          <textarea
            value={descriptionValue ?? ''}
            onChange={e => onEditChange?.('description', e.target.value)}
            rows={2}
            className="flex w-full rounded-sm border border-input bg-transparent px-2 py-1 text-sm text-muted-foreground resize-y mt-1"
            placeholder={t('product.fields.description')}
          />
        ) : (
          project.description && (
            <p className="text-sm text-muted-foreground mt-1">{project.description}</p>
          )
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
          {!editing && (
            <button
              onClick={onStartEdit}
              className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <Pencil className="h-3 w-3" />
              {t('product.edit')}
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

      {editing ? (
        <div>
          <div className="space-y-4">
            {DETAIL_FIELDS.map(({ key, labelKey }) => (
              <DetailField
                key={key}
                label={t(labelKey)}
                value={project[key] || undefined}
                editing
                editValue={editData?.[key] ?? project[key]}
                onChange={value => onEditChange?.(key, value)}
              />
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button
              type="button"
              onClick={onCancelEdit}
              className="inline-flex items-center gap-1 rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              disabled={saving}
            >
              <X className="h-4 w-4" />
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={saving || !nameValue?.trim()}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-40"
            >
              <Check className="h-4 w-4" />
              {saving ? t('common.saving') : t('product.save')}
            </button>
          </div>
        </div>
      ) : (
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
      )}
    </div>
  );
}
