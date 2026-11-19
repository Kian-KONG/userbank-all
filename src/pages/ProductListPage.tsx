import { useState, useRef, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useDeleteProductProjectMutation,
  useProductProjectsQuery,
  useRunProductProjectTestMutation,
  useUploadProductCsvMutation,
} from '../features/product/hooks/useProductProjectQueries';
import { usePersonasQuery } from '@/features/persona/hooks/usePersonaQueries';
import { getErrorMessage } from '../lib/errors';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { PageHeader, PageScrollArea, SurfaceList, SurfaceListRow, SurfacePanel } from '@/components/PageChrome';
import { Button } from '../components/ui/button';
import { Plus, Upload, Trash2, Table2, CheckSquare, Square, Zap, Loader2 } from 'lucide-react';
import { PersonaTag } from '@/components/PersonaTag';
import { getProjectOverallScore } from '@/features/product/lib/evaluation';
import { ProductPersonaSelectModal } from '@/features/product/components/ProductPersonaSelectModal';
import { productProjectClient } from '@/services/product-project-client';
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
  evaluated: '#27272a',
} as const;

function evaluationTagStyle(status: ProductProject['status']): CSSProperties {
  const color = status === 'tested' ? EVALUATION_TAG_COLORS.evaluated : EVALUATION_TAG_COLORS.drafted;
  return { backgroundColor: `${color}33`, color };
}

function formatEvaluatedAt(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
}

function evaluationLabel(project: ProductProject, locale: string, drafted: string): string {
  if (project.status !== 'tested') return drafted;
  return formatEvaluatedAt(project.updatedAt, locale);
}

function ProjectListScore({ project, unavailableTitle }: { project: ProductProject; unavailableTitle: string }) {
  const score = getProjectOverallScore(project);
  if (score == null) {
    return (
      <span className="text-sm text-muted-foreground tabular-nums" title={unavailableTitle}>—</span>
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
  const runTestMutation = useRunProductProjectTestMutation();
  const uploadCsvMutation = useUploadProductCsvMutation();
  const personasQuery = usePersonasQuery();

  const projects = projectsQuery.data ?? [];
  const personas = personasQuery.data ?? [];
  const loading = projectsQuery.isPending && projects.length === 0;

  const error = deleteProjectMutation.error
    ? getErrorMessage(deleteProjectMutation.error, t('errors.projectDelete'))
    : runTestMutation.error
      ? getErrorMessage(runTestMutation.error, t('errors.projectTestRun'))
      : projectsQuery.error
        ? getErrorMessage(projectsQuery.error, t('errors.projectsLoad'))
      : null;

  const [csvData, setCsvData] = useState<CsvUploadResponse | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [batchDeleteError, setBatchDeleteError] = useState<string | null>(null);
  const csvUploading = uploadCsvMutation.isPending;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [batchEvaluating, setBatchEvaluating] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [evalModalOpen, setEvalModalOpen] = useState(false);
  const [evalTarget, setEvalTarget] = useState<'batch' | string | null>(null);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === projects.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(projects.map(p => p.id)));
    }
  };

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

  const openEvaluate = (id: string) => {
    setEvalTarget(id);
    setEvalModalOpen(true);
  };

  const openBatchEvaluate = () => {
    setEvalTarget('batch');
    setEvalModalOpen(true);
  };

  const handleEvaluateConfirm = async (personaIds: string[]) => {
    setEvalModalOpen(false);
    if (evalTarget === 'batch') {
      setBatchEvaluating(true);
      const ids = Array.from(selectedIds);
      for (let i = 0; i < ids.length; i++) {
        setBatchProgress({ current: i + 1, total: ids.length });
        try {
          await runTestMutation.mutateAsync({ id: ids[i], personaIds });
        } catch { /* continue */ }
      }
      setBatchEvaluating(false);
      setBatchProgress(null);
      setSelectedIds(new Set());
      await projectsQuery.refetch();
    } else if (evalTarget) {
      setEvaluatingId(evalTarget);
      try {
        await runTestMutation.mutateAsync({ id: evalTarget, personaIds });
      } catch { /* error shown via mutation */ }
      setEvaluatingId(null);
      setEvalTarget(null);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(t('product.batchDeleteConfirm', { count: selectedIds.size }))) return;
    const ids = Array.from(selectedIds);
    setBatchDeleteError(null);
    try {
      await productProjectClient.batchRemove(ids);
      setSelectedIds(new Set());
      await projectsQuery.refetch();
    } catch (err) {
      setBatchDeleteError(getErrorMessage(err, t('errors.projectDelete')));
    }
  };

  const handleDeleteOne = async (id: string) => {
    try {
      await deleteProjectMutation.mutateAsync(id);
      setSelectedIds(prev => { const next = new Set(prev); next.delete(id); return next; });
    } catch { /* error shown via mutation */ }
  };

  const columns = csvData?.rows?.[0] ? Object.keys(csvData.rows[0]) : [];
  const allSelected = projects.length > 0 && selectedIds.size === projects.length;

  if (loading && projects.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <PageScrollArea className="h-full py-6">
      <PageHeader
        title={t('product.pageTitle')}
        subtitle={t('product.subtitle')}
        actions={(
          <>
            <input ref={fileInputRef} type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
            <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={csvUploading}>
              <Upload className="h-4 w-4" />
              {t('product.uploadCsv')}
            </Button>
            <Button size="sm" onClick={() => navigate(ROUTES.IDEA_NEW)}>
              <Plus className="h-4 w-4" />
              {t('product.newProject')}
            </Button>
          </>
        )}
      />

      {error && <div className="mb-4"><ErrorMessage message={error} /></div>}
      {!error && csvError && <div className="mb-4"><ErrorMessage message={csvError} /></div>}
      {!error && !csvError && batchDeleteError && <div className="mb-4"><ErrorMessage message={batchDeleteError} /></div>}

      {csvData && (
        <SurfacePanel className="mb-6 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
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
        </SurfacePanel>
      )}

      {selectedIds.size > 0 && (
        <div className="mb-3 flex items-center gap-3 px-3 py-2 rounded-[10px] bg-accent/50">
          <span className="text-sm text-muted-foreground">
            {t('product.selectedCount', { count: selectedIds.size, max: projects.length })}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={openBatchEvaluate}
            disabled={batchEvaluating}
          >
            {batchEvaluating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
            {batchEvaluating && batchProgress
              ? t('product.batchEvaluating', { current: batchProgress.current, total: batchProgress.total })
              : t('product.batchEvaluate')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleBatchDelete}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t('product.batchDelete')}
          </Button>
        </div>
      )}

      {projects.length > 0 && (
        <div className="flex items-center gap-2 mb-2">
          <button
            type="button"
            onClick={toggleSelectAll}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            {allSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
            {t('common.selectAll')}
          </button>
        </div>
      )}

      {projects.length === 0 && !csvData && (
        <SurfacePanel className="px-4 py-16 text-center">
          <p className="text-sm font-medium text-muted-foreground">{t('product.empty')}</p>
        </SurfacePanel>
      )}

      {projects.length > 0 && (
        <SurfaceList>
          {projects.map(p => {
            const isSelected = selectedIds.has(p.id);
            const isEvaluating = evaluatingId === p.id;
            return (
              <SurfaceListRow key={p.id} className="group">
                <button
                  type="button"
                  onClick={() => toggleSelect(p.id)}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                >
                  {isSelected ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                </button>
                <ProductIcon name={p.name} />
                <button
                  type="button"
                  onClick={() => navigate(`${ROUTES.IDEA}/test/${p.id}`)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-medium text-foreground">{p.name}</p>
                  {p.description && <p className="mt-0.5 truncate text-xs text-muted-foreground">{p.description}</p>}
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  <div className="min-w-[52px] text-center">
                    <ProjectListScore project={p} unavailableTitle={t('product.scoreUnavailableTitle')} />
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`${ROUTES.IDEA}/test/${p.id}`)}
                    className="min-w-[108px] flex justify-center"
                    title={t('product.viewDetails')}
                  >
                    <PersonaTag
                      className="inline-flex items-center justify-center text-center text-[11px] tabular-nums hover:opacity-80 transition-opacity"
                      style={evaluationTagStyle(p.status)}
                      title={p.status === 'tested' ? formatEvaluatedAt(p.updatedAt, i18n.language) : undefined}
                    >
                      {evaluationLabel(p, i18n.language, t('product.drafted'))}
                    </PersonaTag>
                  </button>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7"
                    disabled={isEvaluating || batchEvaluating}
                    onClick={() => openEvaluate(p.id)}
                  >
                    {isEvaluating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Zap className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleDeleteOne(p.id)}
                    className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-all shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </SurfaceListRow>
            );
          })}
        </SurfaceList>
      )}

      <ProductPersonaSelectModal
        open={evalModalOpen}
        personas={personas}
        onClose={() => { setEvalModalOpen(false); setEvalTarget(null); }}
        onConfirm={handleEvaluateConfirm}
      />
    </PageScrollArea>
  );
}
