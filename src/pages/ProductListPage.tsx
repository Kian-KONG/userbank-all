import { useState, useRef, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useDeleteProductProjectMutation,
  useProductProjectsQuery,
  useUploadProductCsvMutation,
} from '../features/product/hooks/useProductProjectQueries';
import { getErrorMessage } from '../lib/errors';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { Button } from '../components/ui/button';
import { Plus, Upload, Trash2, Table2, RefreshCw } from 'lucide-react';
import { PersonaTag } from '@/components/PersonaTag';
import { getProjectOverallScore } from '@/features/product/lib/evaluation';
import type { CsvUploadResponse, ProductProject } from '../types/product-project';
import { ROUTES } from '@/constants';

const PRODUCT_COLORS = ['#E8A87C', '#5BA0B2', '#D4A0A0', '#A8C4A2', '#D4A574', '#6B8CAB', '#C4B7A6', '#B8A9C9'];

function hashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) { hash = ((hash << 5) - hash) + str.charCodeAt(i); hash |= 0; }
  return Math.abs(hash);
}

function ProductIcon({ name }: { name: string }) {
  const color = PRODUCT_COLORS[hashCode(name) % PRODUCT_COLORS.length];
  return (
    <div className="h-10 w-10 flex items-center justify-center shrink-0">
      <svg width={40} height={40} viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
        <polygon points="10,18 32,8 54,18 32,28" fill={color} opacity={0.85} />
        <polygon points="10,18 10,46 32,56 32,28" fill={color} />
        <polygon points="32,28 32,56 54,46 54,18" fill={color} opacity={0.55} />
        <rect x="18" y="30" width="28" height="12" rx="1" fill={color} opacity={0.25} />
        <rect x="18" y="30" width="28" height="1.5" rx="0.5" fill={color} opacity={0.2} />
        <rect x="18" y="38" width="28" height="1.5" rx="0.5" fill={color} opacity={0.2} />
        <rect x="28" y="44" width="8" height="5" rx="1" fill={color} opacity={0.35} />
      </svg>
    </div>
  );
}

const EVALUATION_TAG_COLORS = {
  drafted: '#43464a',
  evaluated: '#419e98',
} as const;

function evaluationTagStyle(status: ProductProject['status']): CSSProperties {
  const color = status === 'tested' ? EVALUATION_TAG_COLORS.evaluated : EVALUATION_TAG_COLORS.drafted;
  return {
    backgroundColor: `${color}33`,
    color,
  };
}

function formatEvaluatedAt(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
}

function evaluationLabel(project: ProductProject, locale: string, drafted: string): string {
  if (project.status !== 'tested') return drafted;
  return formatEvaluatedAt(project.updatedAt, locale);
}

function ProjectListScore({
  project,
  unavailableTitle,
}: {
  project: ProductProject;
  unavailableTitle: string;
}) {
  const score = getProjectOverallScore(project);

  if (score == null) {
    return (
      <span className="text-sm text-muted-foreground tabular-nums" title={unavailableTitle}>
        —
      </span>
    );
  }

  return (
    <span className="text-sm font-semibold tabular-nums text-primary">
      {score}
      <span className="font-normal text-muted-foreground">/10</span>
    </span>
  );
}

export function ProductListPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const projectsQuery = useProductProjectsQuery();
  const deleteProjectMutation = useDeleteProductProjectMutation();
  const uploadCsvMutation = useUploadProductCsvMutation();
  const projects = projectsQuery.data ?? [];
  const loading = projectsQuery.isPending && projects.length === 0;
  const error = deleteProjectMutation.error
    ? getErrorMessage(deleteProjectMutation.error, t('errors.projectDelete'))
    : projectsQuery.error
      ? getErrorMessage(projectsQuery.error, t('errors.projectsLoad'))
      : null;
  const [csvData, setCsvData] = useState<CsvUploadResponse | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const csvUploading = uploadCsvMutation.isPending;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setCsvError(null);
    try {
      const res = await uploadCsvMutation.mutateAsync(f);
      setCsvData(res);
    } catch (err) {
      setCsvError(getErrorMessage(err, t('errors.csvUpload')));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateWithCsv = () => {
    navigate(ROUTES.IDEA_NEW, { state: csvData ?? undefined });
  };

  const columns = csvData?.rows?.[0] ? Object.keys(csvData.rows[0]) : [];

  if (loading && projects.length === 0) {
    return <div className="flex justify-center py-16"><LoadingSpinner /></div>;
  }

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto scrollbar-none">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-[1.25rem] font-bold">{t('product.pageTitle')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('product.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleCsvUpload}
            className="hidden"
          />
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={csvUploading}>
            {csvUploading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {t('product.uploadCsv')}
          </Button>
          <Button size="sm" onClick={() => navigate(ROUTES.IDEA_NEW)}>
            <Plus className="h-4 w-4" />
            {t('product.newProject')}
          </Button>
        </div>
      </div>

      {error && <div className="mb-4"><ErrorMessage message={error} /></div>}
      {!error && csvError && <div className="mb-4"><ErrorMessage message={csvError} /></div>}

      {csvData && (
        <div className="mb-6 rounded-sm bg-background overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border">
            <span className="text-sm font-medium flex items-center gap-2">
              <Table2 className="h-4 w-4" /> {t('product.csvRowCount', { filename: csvData.filename, count: csvData.count })}
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={handleCreateWithCsv}>{t('product.createWithCsv')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setCsvData(null)}>{t('common.cancel')}</Button>
            </div>
          </div>
          <div className="overflow-auto max-h-64">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border">
                  {columns.map(c => (
                    <th key={c} className="text-left px-3 py-2 font-medium text-muted-foreground whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {csvData.rows.slice(0, 50).map((row, i) => (
                  <tr key={i} className="border-b border-border/50 hover:bg-accent/30">
                    {columns.map(c => (
                      <td key={c} className="px-3 py-1.5 whitespace-nowrap truncate max-w-[200px]">{row[c]}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {projects.length === 0 && !csvData && (
        <p className="py-12 text-center text-muted-foreground">{t('product.empty')}</p>
      )}

      <div className="divide-y divide-[#c3c3c4]">
        {projects.map(p => (
          <div
            key={p.id}
            onClick={() => navigate(`${ROUTES.IDEA}/test/${p.id}`)}
            className="flex items-center gap-4 h-[66px] cursor-pointer hover:text-primary transition-colors group"
          >
            <ProductIcon name={p.name} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{p.name}</p>
              {p.description && <p className="text-xs text-muted-foreground truncate">{p.description}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <div className="min-w-[52px] text-center">
                <ProjectListScore
                  project={p}
                  unavailableTitle={t('product.scoreUnavailableTitle')}
                />
              </div>
              <div className="min-w-[108px] flex justify-center">
                <PersonaTag
                  className="inline-flex items-center justify-center text-center text-[11px] tabular-nums"
                  style={evaluationTagStyle(p.status)}
                  title={p.status === 'tested' ? formatEvaluatedAt(p.updatedAt, i18n.language) : undefined}
                >
                  {evaluationLabel(p, i18n.language, t('product.drafted'))}
                </PersonaTag>
              </div>
            </div>
            <button
              onClick={e => { e.stopPropagation(); void deleteProjectMutation.mutateAsync(p.id); }}
              className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-all shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </main>
  );
}
