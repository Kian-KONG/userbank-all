import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useDeleteProductProjectMutation,
  useProductProjectQuery,
  useRunProductProjectTestMutation,
} from '../features/product/hooks/useProductProjectQueries';
import { usePersonasQuery } from '../features/persona/hooks/usePersonaQueries';
import { ProductEvaluationResults } from '../features/product/components/ProductEvaluationResults';
import { ProductPersonaSelectModal } from '../features/product/components/ProductPersonaSelectModal';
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
  const personasQuery = usePersonasQuery();
  const deleteProjectMutation = useDeleteProductProjectMutation();
  const runTestMutation = useRunProductProjectTestMutation();
  const [showCsv, setShowCsv] = useState(false);
  const [personaModalOpen, setPersonaModalOpen] = useState(false);

  const currentProject = productProjectQuery.data ?? null;
  const evaluation = currentProject?.evaluation ?? null;
  const evaluations = currentProject?.evaluations ?? null;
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

  const initialSelectedIds = currentProject?.personaIds
    ?? (currentProject?.personaId ? [currentProject.personaId] : []);

  const handleRunTest = (personaIds: string[]) => {
    if (!currentProject) return;
    runTestMutation.mutate({ id: currentProject.id, personaIds });
  };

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

      {hasEvaluation && evaluation && (
        <ProductEvaluationResults evaluation={evaluation} evaluations={evaluations} />
      )}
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
        <Button
          size="sm"
          variant={hasEvaluation ? 'ghost' : 'default'}
          onClick={() => setPersonaModalOpen(true)}
          disabled={testRunning}
        >
          {testRunning
            ? <RefreshCw className="h-4 w-4 animate-spin" />
            : <Play className="h-4 w-4" />}
          {hasEvaluation ? t('product.reRun') : t('product.runTest')}
        </Button>
        <Button size="sm" variant="ghost" onClick={handleDelete}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {error && <div className="px-4 py-2"><ErrorMessage message={error} /></div>}
        {content}
      </div>

      <ProductPersonaSelectModal
        open={personaModalOpen}
        personas={personasQuery.data ?? []}
        initialSelectedIds={initialSelectedIds}
        onClose={() => setPersonaModalOpen(false)}
        onConfirm={handleRunTest}
      />
    </main>
  );
}
