import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useProductProjectStore } from '../stores/product-projects';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { ArrowLeft, Play, RefreshCw, Trash2, Table2 } from 'lucide-react';
import { EvaluationRadar } from '../features/product/components/EvaluationRadar';

export function ProductTestPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentProject, evaluation, loading, error, testRunning, fetchProject, runTest, deleteProject } = useProductProjectStore();
  const [hasTested, setHasTested] = useState(false);
  const [showCsv, setShowCsv] = useState(false);

  useEffect(() => {
    if (id) fetchProject(id);
  }, [id, fetchProject]);

  useEffect(() => {
    if (evaluation) setHasTested(true);
  }, [evaluation]);

  const handleDelete = async () => {
    if (!id) return;
    await deleteProject(id);
    navigate('/product');
  };

  if (loading) {
    return <div className="flex justify-center py-16"><LoadingSpinner /></div>;
  }

  if (!currentProject) {
    return <ErrorMessage message="Project not found" />;
  }

  const dimLabels = ['willingness_to_pay', 'strategic_fit', 'feasibility'];
  const dimDisplay: Record<string, string> = {
    willingness_to_pay: t('product.dimensions.wtp'),
    strategic_fit: t('product.dimensions.strategicFit'),
    feasibility: t('product.dimensions.feasibility'),
  };

  const radarData = evaluation?.scores && Object.keys(evaluation.scores).length > 0
    ? dimLabels
        .filter(k => evaluation.scores![k as keyof typeof evaluation.scores] != null)
        .map(k => ({
          dimension: dimDisplay[k] || k,
          score: evaluation.scores![k as keyof typeof evaluation.scores] as number,
        }))
    : null;

  const content = (
    <div className={hasTested ? 'flex gap-0 h-full' : 'flex flex-col items-center justify-center h-full'}>
      <div className={hasTested ? 'w-[42%] overflow-y-auto scrollbar-none border-r border-border p-6' : 'max-w-[640px] w-full p-6'}>
        <div className="mb-6">
          <h1 className="text-[1.25rem] font-bold">{currentProject.name}</h1>
          {currentProject.description && (
            <p className="text-sm text-muted-foreground mt-1">{currentProject.description}</p>
          )}
          <div className="flex items-center gap-2 mt-2">
            <Badge variant={currentProject.status === 'tested' ? 'default' : 'secondary'} className="text-[10px]">
              {currentProject.status === 'tested' ? t('product.tested') : t('product.draft')}
            </Badge>
            {currentProject.csvFilename && (
              <button onClick={() => setShowCsv(!showCsv)} className="text-xs text-primary hover:underline">
                <Table2 className="h-3 w-3 inline mr-1" />{currentProject.csvFilename}
              </button>
            )}
          </div>
        </div>

        {showCsv && currentProject.csvData && (
          <div className="mb-6 overflow-auto max-h-48">
            <h2 className="text-base font-semibold mb-2">{t('product.csvPreview')}</h2>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border">
                  {Object.keys(currentProject.csvData[0] || {}).map(c => (
                    <th key={c} className="text-left px-2 py-1 font-medium text-muted-foreground whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {currentProject.csvData.slice(0, 20).map((row, i) => (
                  <tr key={i} className="border-b border-border/50">
                    {Object.keys(currentProject.csvData![0] || {}).map(c => (
                      <td key={c} className="px-2 py-1 whitespace-nowrap truncate max-w-[150px]">{String(row[c] ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="space-y-4">
          {[
            { k: 'targetAudience', label: t('product.fields.targetAudience') },
            { k: 'ideaDescription', label: t('product.fields.ideaDescription') },
            { k: 'problemStatement', label: t('product.fields.problemStatement') },
            { k: 'valueProposition', label: t('product.fields.valueProposition') },
            { k: 'competitiveLandscape', label: t('product.fields.competitiveLandscape') },
            { k: 'salesModel', label: t('product.fields.salesModel') },
            { k: 'technicalFactors', label: t('product.fields.technicalFactors') },
          ].map(({ k, label }) => {
            const val = (currentProject as any)[k] as string | undefined;
            if (!val) return null;
            return (
              <div key={k}>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">{label}</p>
                <p className="text-sm whitespace-pre-wrap">{val}</p>
              </div>
            );
          })}
        </div>
      </div>

      {hasTested && evaluation && (
        <div className="w-[58%] overflow-y-auto scrollbar-none p-6">
          <h2 className="text-base font-semibold mb-4">{t('product.evaluationResults')}</h2>

          {radarData && radarData.length > 0 && (
            <div className="mb-6">
              <EvaluationRadar data={radarData} />
            </div>
          )}

          {evaluation.overall != null && (
            <div className="flex items-center gap-4 mb-6 p-4 rounded-sm bg-primary/10">
              <div className="text-center">
                <span className="text-3xl font-bold text-primary">{Math.round(evaluation.overall)}</span>
                <p className="text-xs text-muted-foreground">{t('product.overallScore')}</p>
              </div>
              {evaluation.summary && (
                <p className="text-sm text-muted-foreground">{evaluation.summary}</p>
              )}
            </div>
          )}

          {evaluation.raw && !evaluation.scores && (
            <pre className="text-sm whitespace-pre-wrap text-muted-foreground bg-muted/40 p-4 rounded-sm">{evaluation.raw}</pre>
          )}
        </div>
      )}
    </div>
  );

  return (
    <main className="mx-auto max-w-[1120px] h-full flex flex-col">
      <div className="shrink-0 px-4 py-2 flex items-center gap-1">
        <button
          onClick={() => navigate('/product')}
          className="h-7 w-7 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors mr-auto"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        {!hasTested && (
          <Button size="sm" onClick={() => runTest(currentProject.id)} disabled={testRunning}>
            {testRunning ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {t('product.runTest')}
          </Button>
        )}
        {hasTested && (
          <Button size="sm" variant="outline" onClick={() => runTest(currentProject.id)} disabled={testRunning}>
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
