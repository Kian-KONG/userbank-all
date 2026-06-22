import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Skeleton } from '../components/ui/skeleton';
import { Card } from '../components/ui/card';
import { ErrorMessage } from '../components/ErrorMessage';
import { knowledgeClient } from '../services/knowledge-client';
import { getErrorMessage } from '../lib/errors';
import { ArrowLeft, Save, Check, FileText, Image as ImageIcon, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useState, useRef, useEffect, useCallback } from 'react';
import type { KnowledgeDocumentPage, KnowledgeDocumentStatus, KnowledgeSourceType } from '../types/knowledge';

function statusIcon(status: KnowledgeDocumentStatus) {
  switch (status) {
    case 'pending':
    case 'processing':
      return <Loader2 className="h-4 w-4 animate-spin" />;
    case 'completed':
      return <CheckCircle2 className="h-4 w-4" />;
    case 'failed':
      return <AlertCircle className="h-4 w-4 text-destructive" />;
  }
}

function statusLabel(status: KnowledgeDocumentStatus) {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'processing':
      return 'Processing';
    case 'completed':
      return 'Ready';
    case 'failed':
      return 'Error';
  }
}

interface PageSectionProps {
  docId: string;
  page: KnowledgeDocumentPage;
  sourceType: KnowledgeSourceType;
  groupId: string;
}

function PageSection({ docId, page, sourceType }: PageSectionProps) {
  const [content, setContent] = useState(page.content);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fullText, setFullText] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setContent(page.content);
  }, [page.content]);

  useEffect(() => {
    if (sourceType === 'text') {
      knowledgeClient.getPageContent(docId, page.pageNumber)
        .then((r) => setFullText(r.content))
        .catch((err) => setLoadError(getErrorMessage(err)));
    } else {
      knowledgeClient.getPageImageUrl(docId, page.pageNumber)
        .then((r) => setImageUrl(r.url))
        .catch((err) => setLoadError(getErrorMessage(err)));
    }
  }, [docId, page.pageNumber, sourceType]);

  const doSave = useCallback(async () => {
    setSaving(true);
    setLoadError(null);
    try {
      await knowledgeClient.updatePage(docId, page.pageNumber, content);
      setSaved(true);
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }, [docId, page.pageNumber, content]);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setSaved(false);
    timerRef.current = setTimeout(() => {
      doSave();
    }, 10000);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [content, doSave]);

  return (
    <div id={`page-${page.pageNumber}`} className="scroll-mt-4">
      <h3 className="text-sm font-semibold mb-3 text-muted-foreground">
        Page {page.pageNumber}
      </h3>
      <div className="flex gap-4">
        <div className="w-1/2">
          {loadError && <ErrorMessage message={loadError} />}
          {sourceType === 'text' ? (
            fullText ? (
              <div className="whitespace-pre-wrap text-sm text-muted-foreground border rounded-sm p-3 bg-muted/30 max-h-[400px] overflow-y-auto">
                {fullText}
              </div>
            ) : (
              <Skeleton className="h-32 w-full" />
            )
          ) : (
            imageUrl ? (
              <img
                src={imageUrl}
                alt={`Page ${page.pageNumber}`}
                className="w-full rounded-sm border"
              />
            ) : (
              <Skeleton className="h-32 w-full" />
            )
          )}
        </div>
        <div className="w-1/2 space-y-2">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={sourceType === 'image' ? 12 : 20}
            className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y"
          />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {saving && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Saving...
                </span>
              )}
              {saved && !saving && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Check className="h-3 w-3" />
                  Saved
                </span>
              )}
            </div>
            <Button size="sm" variant="secondary" onClick={doSave} disabled={saving}>
              <Save className="h-4 w-4 mr-1.5" />
              Save
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function KnowledgeDocumentPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const docQuery = useQuery({
    queryKey: ['knowledge-document', id],
    queryFn: () => knowledgeClient.getDocument(id!),
    enabled: Boolean(id),
  });

  const doc = docQuery.data;

  const scrollToPage = (pageNumber: number) => {
    const el = document.getElementById(`page-${pageNumber}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (docQuery.isPending) {
    return (
      <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
        <div className="mb-6">
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-4 w-48 mt-2" />
        </div>
        <div className="space-y-6">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-4">
              <Skeleton className="h-4 w-20 mb-3" />
              <div className="flex gap-4">
                <Skeleton className="h-48 w-1/2" />
                <Skeleton className="h-48 w-1/2" />
              </div>
            </Card>
          ))}
        </div>
      </main>
    );
  }

  if (docQuery.error || !doc) {
    return (
      <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
        <Button
          variant="ghost"
          size="sm"
          className="mb-4 -ml-2"
          onClick={() => navigate('/knowledge')}
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Back to Knowledge Base
        </Button>
        <ErrorMessage message={docQuery.error ? getErrorMessage(docQuery.error) : 'Document not found.'} />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
      {/* Back button */}
      <Button
        variant="ghost"
        size="sm"
        className="mb-4 -ml-2"
        onClick={() => navigate('/knowledge')}
      >
        <ArrowLeft className="h-4 w-4 mr-1.5" />
        Back to Knowledge Base
      </Button>

      {/* Document Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3">
          {doc.sourceType === 'image' ? (
            <ImageIcon className="h-8 w-8 text-muted-foreground shrink-0" />
          ) : (
            <FileText className="h-8 w-8 text-muted-foreground shrink-0" />
          )}
          <div className="min-w-0">
            <h1 className="text-[1.25rem] font-bold truncate">{doc.filename}</h1>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <Badge variant="outline" className="text-[10px] h-5">
                {doc.sourceType === 'image' ? 'Image' : 'Text'}
              </Badge>
              <Badge
                variant={
                  doc.status === 'failed' ? 'destructive'
                  : doc.status === 'completed' ? 'default'
                  : 'secondary'
                }
                className="text-[10px] h-5 gap-1"
              >
                {statusIcon(doc.status)}
                {statusLabel(doc.status)}
              </Badge>
              {doc.pageCount != null && (
                <span className="text-xs text-muted-foreground">
                  {doc.pageCount} page{doc.pageCount !== 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Page Navigation */}
      {doc.pages.length > 1 && (
        <div className="mb-6 flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-muted-foreground mr-1">Page:</span>
          {doc.pages.map((page) => (
            <button
              key={page.pageNumber}
              onClick={() => scrollToPage(page.pageNumber)}
              className="inline-flex items-center justify-center h-7 min-w-[2rem] px-2 rounded-sm text-xs border border-border bg-background hover:bg-muted transition-colors"
            >
              {page.pageNumber}
            </button>
          ))}
        </div>
      )}

      {/* Page Sections */}
      <div className="space-y-8">
        {doc.pages.map((page) => (
          <Card key={page.pageNumber} className="p-4">
            <PageSection
              docId={doc.id}
              page={page}
              sourceType={doc.sourceType}
              groupId={doc.groupId}
            />
          </Card>
        ))}
      </div>

      {/* Bottom back button */}
      <div className="mt-8 pb-8">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2"
          onClick={() => navigate('/knowledge')}
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Back to Knowledge Base
        </Button>
      </div>
    </main>
  );
}
