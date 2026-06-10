import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useDeleteProductProjectMutation,
  useProductProjectQuery,
  useRunProductProjectTestMutation,
} from '../features/product/hooks/useProductProjectQueries';
import { ProductEvaluationPanel } from '../features/product/components/ProductEvaluationPanel';
import { hasDisplayableEvaluation } from '../features/product/lib/evaluation';
import { ProductProjectDetailsPanel } from '../features/product/components/ProductProjectDetailsPanel';
import { getErrorMessage } from '../lib/errors';
import { ROUTES } from '@/constants';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { Button } from '../components/ui/button';
import { ArrowLeft, Play, RefreshCw, Trash2 } from 'lucide-react';

export function ProductTestPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const productProjectQuery = useProductProjectQuery(id);
  const deleteProjectMutation = useDeleteProductProjectMutation();
  const runTestMutation = useRunProductProjectTestMutation();
  const [showCsv, setShowCsv] = useState(false);

  const currentProject = productProjectQuery.data ?? null;
  const evaluation = currentProject?.evaluation ?? null;
  const loading = productProjectQuery.isPending && !currentProject;
  const testRunning = runTestMutation.isPending;
  const error = deleteProjectMutation.error
    ? getErrorMessage(deleteProjectMutation.error, t('errors.projectDelete'))
    : runTestMutation.error
      ? getErrorMessage(runTestMutation.error, t('errors.projectTestRun'))
      : productProjectQuery.error
        ? getErrorMessage(productProjectQuery.error, t('errors.projectLoad'))
        : null;
  const hasEvaluation = hasDisplayableEvaluation(evaluation);

  const handleDelete = async () => {
    if (!id) return;
    try {
      await deleteProjectMutation.mutateAsync(id);
      navigate(ROUTES.IDEA);
    } catch {
      return;
    }
  };

  if (loading) {
    return <div className="flex justify-center py-16"><LoadingSpinner /></div>;
  }

  if (!currentProject) {
    return <ErrorMessage message={error ?? t('product.notFound')} />;
  }

  const content = (
    <div className={hasEvaluation ? 'flex gap-0 h-full' : 'flex flex-col items-center justify-center h-full'}>
      <ProductProjectDetailsPanel
        project={currentProject}
        hasEvaluation={hasEvaluation}
        showCsv={showCsv}
        onToggleCsv={() => setShowCsv((value) => !value)}
      />

      {hasEvaluation && evaluation && <ProductEvaluationPanel evaluation={evaluation} />}
    </div>
  );

  return (
    <main className="mx-auto max-w-[1120px] h-full flex flex-col">
      <div className="shrink-0 px-4 py-2 flex items-center gap-1">
        <button
          onClick={() => navigate(ROUTES.IDEA)}
          className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-auto"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        {!hasEvaluation && (
          <Button
            size="sm"
            onClick={() => runTestMutation.mutate({
              id: currentProject.id,
              personaId: currentProject.personaId ?? undefined,
            })}
            disabled={testRunning}
          >
            {testRunning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {t('product.runTest')}
          </Button>
        )}
        {hasEvaluation && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => runTestMutation.mutate({
              id: currentProject.id,
              personaId: currentProject.personaId ?? undefined,
            })}
            disabled={testRunning}
          >
            {testRunning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {t('product.reRun')}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={handleDelete}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {error && <div className="px-4 py-2"><ErrorMessage message={error} /></div>}
        {content}
      </div>
    </main>
  );
}
