import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCreateProductProjectMutation } from '../features/product/hooks/useProductProjectQueries';
import { getErrorMessage } from '../lib/errors';
import { ErrorMessage } from '../components/ErrorMessage';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { ArrowLeft } from 'lucide-react';
import type { CsvUploadResponse } from '../types/product-project';
import { ROUTES } from '@/constants';

const FIELDS: { key: string; i18n: string }[] = [
  { key: 'name', i18n: 'product.fields.name' },
  { key: 'description', i18n: 'product.fields.description' },
  { key: 'ideaDescription', i18n: 'product.fields.ideaDescription' },
  { key: 'problemStatement', i18n: 'product.fields.problemStatement' },
  { key: 'valueProposition', i18n: 'product.fields.valueProposition' },
  { key: 'competitiveLandscape', i18n: 'product.fields.competitiveLandscape' },
  { key: 'salesModel', i18n: 'product.fields.salesModel' },
  { key: 'technicalFactors', i18n: 'product.fields.technicalFactors' },
  { key: 'targetAudience', i18n: 'product.fields.targetAudience' },
];

export function ProductFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const csvState = (location.state as CsvUploadResponse | null);
  const createProjectMutation = useCreateProductProjectMutation();
  const [error, setError] = useState<string | null>(null);
  const saving = createProjectMutation.isPending;

  const [form, setForm] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const f of FIELDS) init[f.key] = '';
    return init;
  });

  const handleSave = async () => {
    if (!form.name.trim()) return;
    setError(null);
    try {
      const project = await createProjectMutation.mutateAsync({
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        ideaDescription: form.ideaDescription.trim() || undefined,
        problemStatement: form.problemStatement.trim() || undefined,
        valueProposition: form.valueProposition.trim() || undefined,
        competitiveLandscape: form.competitiveLandscape.trim() || undefined,
        salesModel: form.salesModel.trim() || undefined,
        technicalFactors: form.technicalFactors.trim() || undefined,
        targetAudience: form.targetAudience.trim() || undefined,
        csvData: csvState?.rows ?? undefined,
        csvFilename: csvState?.filename ?? undefined,
      });
      navigate(`${ROUTES.IDEA}/test/${project.id}`, { replace: true });
    } catch (e) {
      setError(getErrorMessage(e, t('errors.projectCreate')));
    }
  };

  return (
    <main className="mx-auto max-w-[1120px] px-4 py-6 h-full flex flex-col">
      <div className="shrink-0">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors mb-4"
        >
          <ArrowLeft className="h-3 w-3" />
          {t('product.backToList')}
        </button>

        <h1 className="text-[1.25rem] font-bold mb-6">{t('product.newProject')}</h1>
        {error && <div className="mb-4"><ErrorMessage message={error} /></div>}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-none">
        <div className="bg-background rounded-sm p-6 space-y-4">
          {FIELDS.map(f => (
            <div key={f.key}>
              <label className="text-sm font-medium mb-1 block">{t(f.i18n)}</label>
              {f.key === 'description' || f.key === 'ideaDescription' || f.key === 'problemStatement' || f.key === 'valueProposition' || f.key === 'competitiveLandscape' ? (
                <textarea
                  value={form[f.key]}
                  onChange={e => setForm(s => ({ ...s, [f.key]: e.target.value }))}
                  rows={3}
                  className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y"
                  placeholder={t(f.i18n)}
                />
              ) : (
                <Input
                  value={form[f.key]}
                  onChange={e => setForm(s => ({ ...s, [f.key]: e.target.value }))}
                  placeholder={t(f.i18n)}
                />
              )}
            </div>
          ))}

          {csvState && (
            <div className="text-xs text-muted-foreground">
              {t('product.csvRowCount', { filename: csvState.filename, count: csvState.count })}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 mt-4 pb-6">
          <Button variant="outline" onClick={() => navigate(-1)}>{t('persona.form.cancel')}</Button>
          <Button onClick={handleSave} disabled={saving || !form.name.trim()}>
            {saving ? t('common.saving') : t('product.create')}
          </Button>
        </div>
      </div>
    </main>
  );
}
