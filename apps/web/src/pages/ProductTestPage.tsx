import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  useDeleteProductProjectMutation,
  useProductProjectQuery,
  useRunProductProjectTestMutation,
  useUpdateProductProjectMutation,
} from '../features/product/hooks/useProductProjectQueries';
import { usePersonasQuery } from '../features/persona/hooks/usePersonaQueries';
import { ProductEvaluationResults } from '../features/product/components/ProductEvaluationResults';
import { ProductPersonaSelectModal } from '../features/product/components/ProductPersonaSelectModal';
import { hasDisplayableEvaluation } from '../features/product/lib/evaluation';
import { ProductProjectDetailsPanel } from '../features/product/components/ProductProjectDetailsPanel';
import { getErrorMessage } from '../lib/errors';
import { ROUTES } from '@/constants';
import { PAGE_INSET_CLASS } from '@/components/PageChrome';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { Button } from '../components/ui/button';
import { ArrowLeft, Play, RefreshCw, Trash2 } from 'lucide-react';
import type { ProductProject } from '@/types/product-project';

function buildEditData(project: ProductProject): Record<string, string> {
  return {
    name: project.name,
    description: project.description,
    problemStatement: project.problemStatement,
    valueProposition: project.valueProposition,
    competitiveLandscape: project.competitiveLandscape,
    salesModel: project.salesModel,
    technicalFactors: project.technicalFactors,
  };
}

function pickChangedFields(
  editData: Record<string, string>,
  project: ProductProject,
): Record<string, string> {
  const current: Record<string, string> = {
    name: project.name,
    description: project.description,
    problemStatement: project.problemStatement,
    valueProposition: project.valueProposition,
    competitiveLandscape: project.competitiveLandscape,
    salesModel: project.salesModel,
    technicalFactors: project.technicalFactors,
  };
  const result: Record<string, string> = {};
  const keys = Object.keys(editData);
  for (const key of keys) {
    const curValue = current[key] ?? '';
    const next = editData[key]?.trim() ?? '';
    if (next !== curValue && next.length > 0) {
      result[key] = next;
    }
  }
  return result;
}

export function ProductTestPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const productProjectQuery = useProductProjectQuery(id);
  const personasQuery = usePersonasQuery();
  const deleteProjectMutation = useDeleteProductProjectMutation();
  const runTestMutation = useRunProductProjectTestMutation();
  const updateProjectMutation = useUpdateProductProjectMutation();
  const [showCsv, setShowCsv] = useState(false);
  const [personaModalOpen, setPersonaModalOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState<Record<string, string> | null>(null);
  const [isEdited, setIsEdited] = useState(false);

  const currentProject = productProjectQuery.data ?? null;
  const evaluation = currentProject?.evaluation ?? null;
  const evaluations = currentProject?.evaluations ?? null;
  const loading = productProjectQuery.isPending && !currentProject;
  const testRunning = runTestMutation.isPending;
  const saving = updateProjectMutation.isPending;
  const error = deleteProjectMutation.error
    ? getErrorMessage(deleteProjectMutation.error, t('errors.projectDelete'))
    : runTestMutation.error
      ? getErrorMessage(runTestMutation.error, t('errors.projectTestRun'))
      : updateProjectMutation.error
        ? getErrorMessage(updateProjectMutation.error, t('errors.projectUpdate'))
        : productProjectQuery.error
          ? getErrorMessage(productProjectQuery.error, t('errors.projectLoad'))
          : null;
  const hasEvaluation = hasDisplayableEvaluation(evaluation);
  const showReEvaluate = hasEvaluation && isEdited;

  const initialSelectedIds = currentProject?.personaIds
    ?? (currentProject?.personaId ? [currentProject.personaId] : []);

  const handleRunTest = (personaIds: string[]) => {
    if (!currentProject) return;
    setIsEdited(false);
    runTestMutation.mutate({ id: currentProject.id, personaIds });
  };

  const handleDelete = async () => {
    if (!id) return;
    try {
      await deleteProjectMutation.mutateAsync(id);
      navigate(ROUTES.IDEA);
    } catch { return; }
  };

  const handleStartEdit = () => {
    if (!currentProject) return;
    setEditData(buildEditData(currentProject));
    setEditing(true);
  };

  const handleEditChange = (key: string, value: string) => {
    setEditData(prev => ({ ...prev, [key]: value }));
  };

  const handleCancelEdit = () => {
    setEditing(false);
    setEditData(null);
  };

  const handleSave = async () => {
    if (!currentProject || !editData || !id) return;
    const changed = pickChangedFields(editData, currentProject);
    if (Object.keys(changed).length === 0) {
      setEditing(false);
      setEditData(null);
      return;
    }
    try {
      await updateProjectMutation.mutateAsync({ id, input: changed });
      setEditing(false);
      setEditData(null);
      setIsEdited(true);
    } catch { /* error shown via mutation.error */ }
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
        editing={editing}
        editData={editData}
        onEditChange={handleEditChange}
        onStartEdit={handleStartEdit}
        onSave={handleSave}
        onCancelEdit={handleCancelEdit}
        saving={saving}
      />

      {hasEvaluation && evaluation && (
        <ProductEvaluationResults evaluation={evaluation} evaluations={evaluations} />
      )}
    </div>
  );

  return (
    <main className="h-full flex flex-col">
      <div className={`shrink-0 py-2 flex items-center gap-1 ${PAGE_INSET_CLASS}`}>
        <button
          onClick={() => navigate(ROUTES.IDEA)}
          className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-auto"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        <Button
          size="sm"
          variant={showReEvaluate ? 'default' : hasEvaluation ? 'ghost' : 'default'}
          onClick={() => setPersonaModalOpen(true)}
          disabled={testRunning}
        >
          {testRunning
            ? <RefreshCw className="h-4 w-4 animate-spin" />
            : <Play className="h-4 w-4" />}
          {showReEvaluate ? t('product.reRun') : hasEvaluation ? null : t('product.runTest')}
        </Button>
        <Button size="sm" variant="ghost" onClick={handleDelete}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {error && <div className={`${PAGE_INSET_CLASS} py-2`}><ErrorMessage message={error} /></div>}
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
