import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Skeleton } from '../components/ui/skeleton';
import { Card } from '../components/ui/card';
import { ErrorMessage } from '../components/ErrorMessage';
import { knowledgeClient } from '../services/knowledge-client';
import { getErrorMessage } from '../lib/errors';
import { effectiveIndexedPages, isRetryableImageDocument, preferLatestDocumentByFilename, showImageIndexProgress, imageIndexErrorMessageClass } from '../lib/knowledge-document';
import { knowledgeFileKind, knowledgeFileKindLabelKey } from '@/lib/knowledge-file-type';
import { Markdown } from '@/components/Markdown';
import { useAllKnowledgeDocuments } from '@/features/knowledge/hooks/useKnowledgeDocuments';
import { ROUTES } from '@/constants';
import { ArrowLeft, Save, Check, FileText, Image as ImageIcon, Loader2, CheckCircle2, AlertCircle, CircleStop, ChevronDown, ChevronRight, Pencil } from 'lucide-react';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { KnowledgeDocumentPage, KnowledgeDocumentStatus, KnowledgeSourceType } from '../types/knowledge';

function statusIcon(status: KnowledgeDocumentStatus) {
  switch (status) {
    case 'pending':
    case 'processing':
      return <Loader2 className="h-4 w-4 animate-spin" />;
    case 'partial':
      return <AlertCircle className="h-4 w-4 text-amber-600" />;
    case 'completed':
      return <CheckCircle2 className="h-4 w-4" />;
    case 'failed':
      return <AlertCircle className="h-4 w-4 text-destructive" />;
    case 'cancelled':
      return <CircleStop className="h-4 w-4 text-muted-foreground" />;
  }
}

function statusLabel(status: KnowledgeDocumentStatus, t: TFunction) {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'processing':
      return 'Processing';
    case 'partial':
      return t('knowledge.statusPartial', { defaultValue: 'Partial' });
    case 'completed':
      return 'Ready';
    case 'failed':
      return 'Error';
    case 'cancelled':
      return 'Cancelled';
  }
}
const chunkMarkdownClassName =
  'min-w-0 max-w-full text-sm text-muted-foreground border rounded-sm p-3 bg-muted/30 max-h-[480px] overflow-y-auto overflow-x-hidden';

interface EditableChunkContentProps {
  content: string;
  canEdit: boolean;
  onSave: (value: string) => Promise<void>;
  rows?: number;
  placeholder?: string;
}

function EditableChunkContent({
  content,
  canEdit,
  onSave,
  rows = 16,
  placeholder,
}: EditableChunkContentProps) {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(content);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isEditing) {
      setDraft(content);
    }
  }, [content, isEditing]);

  const handleStartEdit = () => {
    setDraft(content);
    setIsEditing(true);
    setSaved(false);
    setSaveError(null);
  };

  const handleCancel = () => {
    setDraft(content);
    setIsEditing(false);
    setSaveError(null);
  };

  const handleSave = async () => {
    const trimmed = draft.trim();
    if (!trimmed) return;

    if (trimmed === content.trim()) {
      setIsEditing(false);
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      await onSave(trimmed);
      setIsEditing(false);
      setSaved(true);
    } catch (err) {
      setSaveError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSave();
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      handleCancel();
    }
  };

  return (
    <div className="space-y-2">
      {isEditing ? (
        <textarea
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setSaved(false);
          }}
          onKeyDown={handleKeyDown}
          rows={rows}
          placeholder={placeholder}
          autoFocus
          className="flex w-full rounded-sm border border-input bg-transparent px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-y min-h-[12rem]"
        />
      ) : (
        <div className={chunkMarkdownClassName}>
          {content.trim() ? (
            <Markdown content={content} />
          ) : (
            <p className="text-muted-foreground italic">{placeholder}</p>
          )}
        </div>
      )}

      {saveError && <ErrorMessage message={saveError} />}

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-h-7">
          {saving && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" />
              {t('knowledge.saving')}
            </span>
          )}
          {saved && !saving && !isEditing && (
            <span className="text-xs text-muted-foreground flex items-center gap-1">
              <Check className="h-3 w-3" />
              {t('knowledge.savedIndex')}
            </span>
          )}
          {isEditing && (
            <span className="text-xs text-muted-foreground">{t('knowledge.editHint')}</span>
          )}
        </div>

        {canEdit && (
          <div className="flex items-center gap-2">
            {!isEditing ? (
              <Button type="button" size="sm" variant="outline" onClick={handleStartEdit}>
                <Pencil className="h-4 w-4 mr-1.5" />
                {t('knowledge.editChunk')}
              </Button>
            ) : (
              <>
                <Button type="button" size="sm" variant="ghost" onClick={handleCancel} disabled={saving}>
                  {t('knowledge.cancelEdit')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleSave()}
                  disabled={saving || !draft.trim()}
                >
                  <Save className="h-4 w-4 mr-1.5" />
                  {t('knowledge.saveChunk')}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface PageSectionProps {
  docId: string;
  page: KnowledgeDocumentPage;
  sourceType: KnowledgeSourceType;
  canEdit: boolean;
  /** PDF/image docs: collapsed by default; content and images load on demand. */
  lazyLoad?: boolean;
}

function PageSection({ docId, page, sourceType, canEdit, lazyLoad = false }: PageSectionProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(true);
  const [content, setContent] = useState('');
  const [contentLoaded, setContentLoaded] = useState(false);
  const [fullText, setFullText] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageRequested, setImageRequested] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!expanded) return;

    let cancelled = false;

    async function loadPageContent() {
      setLoadError(null);
      setContentLoaded(false);

      try {
        const contentRes = await knowledgeClient.getPageContent(docId, page.pageNumber);
        if (cancelled) return;

        const indexedText = contentRes.content;
        setContent(indexedText);
        setContentLoaded(true);

        if (sourceType === 'text') {
          setFullText(indexedText);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(getErrorMessage(err));
        }
      }
    }

    void loadPageContent();

    return () => {
      cancelled = true;
    };
  }, [docId, page.pageNumber, sourceType, expanded]);

  useEffect(() => {
    if (!expanded || !imageRequested || sourceType === 'text') return;

    let cancelled = false;

    async function loadPageImage() {
      setImageLoading(true);
      setLoadError(null);

      try {
        const { url: remoteUrl, proxy } = await knowledgeClient.getPageImageUrl(docId, page.pageNumber);
        if (cancelled) return;

        if (remoteUrl) {
          setImageUrl(remoteUrl);
        } else if (proxy) {
          const objectUrl = await knowledgeClient.getPageImageObjectUrl(docId, page.pageNumber);
          if (cancelled) {
            URL.revokeObjectURL(objectUrl);
            return;
          }
          objectUrlRef.current = objectUrl;
          setImageUrl(objectUrl);
        } else {
          setImageUrl(null);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(getErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setImageLoading(false);
        }
      }
    }

    void loadPageImage();

    return () => {
      cancelled = true;
    };
  }, [docId, page.pageNumber, sourceType, expanded, imageRequested]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  const handleLoadPreview = () => {
    setImageRequested(true);
  };

  const handleSaveChunk = useCallback(async (newContent: string) => {
    await knowledgeClient.updatePage(docId, page.pageNumber, newContent);
    setContent(newContent);
  }, [docId, page.pageNumber]);

  const leftLabel = sourceType === 'text' ? 'Source text' : 'Page preview';
  const rightLabel = sourceType === 'text' ? 'Indexed text' : 'Extracted description';

  const collapsedPreview = page.content?.trim();

  return (
    <div id={`page-${page.pageNumber}`} className="scroll-mt-4">
      {lazyLoad ? (
        <button
          type="button"
          className="flex w-full items-center gap-2 mb-3 text-left"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
        >
          {expanded ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <h3 className="text-sm font-semibold text-muted-foreground">
            {t('knowledge.chunkLabel', { index: page.pageNumber })}
          </h3>
          {!expanded && collapsedPreview && (
            <span className="text-xs text-muted-foreground truncate flex-1">
              {collapsedPreview}
            </span>
          )}
        </button>
      ) : (
        <h3 className="text-sm font-semibold mb-3 text-muted-foreground">
          Page {page.pageNumber}
        </h3>
      )}

      {(!lazyLoad || expanded) && (
      <div className="flex flex-col md:flex-row gap-4">
        {lazyLoad ? (
          <>
            <div className="w-full md:w-1/2 space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{leftLabel}</p>
              {loadError && <ErrorMessage message={loadError} />}
              {!imageUrl && !imageLoading && !imageRequested && (
                <Button type="button" variant="outline" size="sm" onClick={handleLoadPreview}>
                  <ImageIcon className="h-4 w-4 mr-1.5" />
                  {t('knowledge.loadPagePreview')}
                </Button>
              )}
              {imageLoading && (
                <div className="flex items-center justify-center h-32 border rounded-sm bg-muted/30">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  <span className="ml-2 text-sm text-muted-foreground">{t('knowledge.loadingPreview')}</span>
                </div>
              )}
              {imageUrl && (
                <img
                  src={imageUrl}
                  alt={`Page ${page.pageNumber}`}
                  className="w-full rounded-sm border bg-muted/20"
                />
              )}
              {imageRequested && !imageLoading && !imageUrl && contentLoaded && (
                <p className="text-sm text-muted-foreground border rounded-sm p-3 bg-muted/30">
                  Page image not available.
                </p>
              )}
            </div>
            <div className="w-full md:w-1/2 space-y-2">
              <p className="text-xs font-medium text-muted-foreground">{rightLabel}</p>
              {contentLoaded ? (
                <EditableChunkContent
                  content={content}
                  canEdit={canEdit}
                  onSave={handleSaveChunk}
                  rows={16}
                  placeholder="Vision description will appear after indexing completes."
                />
              ) : (
                <Skeleton className="h-48 w-full" />
              )}
            </div>
          </>
        ) : (
        <>
        <div className="w-full md:w-1/2 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">{leftLabel}</p>
          {loadError && <ErrorMessage message={loadError} />}
          {sourceType === 'text' ? (
            contentLoaded && fullText ? (
              <div className={chunkMarkdownClassName}>
                <Markdown content={fullText} />
              </div>
            ) : (
              <Skeleton className="h-48 w-full" />
            )
          ) : imageUrl ? (
            <img
              src={imageUrl}
              alt={`Page ${page.pageNumber}`}
              className="w-full rounded-sm border bg-muted/20"
            />
          ) : contentLoaded ? (
            <p className="text-sm text-muted-foreground border rounded-sm p-3 bg-muted/30">
              Page image not available.
            </p>
          ) : (
            <Skeleton className="h-48 w-full" />
          )}
        </div>
        <div className="w-full md:w-1/2 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">{rightLabel}</p>
          {contentLoaded ? (
            <EditableChunkContent
              content={content}
              canEdit={canEdit}
              onSave={handleSaveChunk}
              rows={sourceType === 'image' ? 16 : 20}
              placeholder={sourceType === 'image' ? 'Vision description will appear after indexing completes.' : undefined}
            />
          ) : (
            <Skeleton className="h-48 w-full" />
          )}
        </div>
        </>
        )}
      </div>
      )}
    </div>
  );
}

export function KnowledgeDocumentPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const docQuery = useQuery({
    queryKey: ['knowledge-document', id],
    queryFn: () => knowledgeClient.getDocument(id!),
    enabled: Boolean(id),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'pending' || status === 'processing' ? 3000 : false;
    },
  });

  const doc = docQuery.data;
  const isIndexing = doc?.status === 'pending' || doc?.status === 'processing';
  const allDocsQuery = useAllKnowledgeDocuments();
  const currentVisible = doc
    ? preferLatestDocumentByFilename(allDocsQuery.data ?? [doc]).find((item) => item.filename === doc.filename)
    : undefined;

  const backPath = ROUTES.KNOWLEDGE;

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

  if (doc && currentVisible && currentVisible.id !== doc.id) {
    return <Navigate to={`/knowledge/documents/${currentVisible.id}`} replace />;
  }

  if (docQuery.error || !doc) {
    return (
      <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
        <Button
          variant="ghost"
          size="sm"
          className="mb-4 -ml-2"
          onClick={() => navigate(backPath)}
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          {t('knowledge.backToList')}
        </Button>
        <ErrorMessage message={docQuery.error ? getErrorMessage(docQuery.error) : 'Document not found.'} />
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
      <Button
        variant="ghost"
        size="sm"
        className="mb-4 -ml-2"
        onClick={() => navigate(backPath)}
      >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          {t('knowledge.backToList')}
        </Button>

      <div className="mb-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {doc.sourceType === 'image' ? (
              <ImageIcon className="h-8 w-8 text-muted-foreground shrink-0" />
            ) : (
              <FileText className="h-8 w-8 text-muted-foreground shrink-0" />
            )}
            <div className="min-w-0">
              <h1 className="text-[1.25rem] font-bold truncate">{doc.filename}</h1>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <Badge variant="outline" className="text-[10px] h-5">
                  {t(knowledgeFileKindLabelKey(knowledgeFileKind(doc.filename)))}
                </Badge>
                <Badge variant="secondary" className="text-[10px] h-5">
                  {t('knowledge.sharedBadge')}
                </Badge>
                {doc.status !== 'completed' && (
                  <Badge
                    variant={
                      doc.status === 'failed' ? 'destructive'
                      : 'secondary'
                    }
                    className="text-[10px] h-5 gap-1"
                  >
                    {statusIcon(doc.status)}
                    {statusLabel(doc.status, t)}
                  </Badge>
                )}
                {doc.pageCount != null && doc.pageCount > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {t('knowledge.pageCount', { count: doc.pageCount })}
                  </span>
                )}
                {showImageIndexProgress(doc) && (
                  <span className="text-xs text-muted-foreground">
                    {t('knowledge.indexProgress', {
                      indexed: effectiveIndexedPages(doc),
                      total: doc.pageCount,
                      defaultValue: '{{indexed}}/{{total}} pages indexed',
                    })}
                  </span>
                )}
              </div>
              {doc.errorMsg && isRetryableImageDocument(doc) && (
                <p className={`text-xs mt-2 ${imageIndexErrorMessageClass(doc.status)}`}>{doc.errorMsg}</p>
              )}
              {doc.status === 'cancelled' && (
                <p className="text-xs text-muted-foreground mt-2">
                  {t('knowledge.cancelledHint', 'Indexing was cancelled.')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {isIndexing && doc.pages.length === 0 && (
        <Card className="p-8 mb-6">
          <div className="flex flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            <p className="text-sm font-medium">Indexing document…</p>
            <p className="text-xs text-muted-foreground max-w-md">
              Page previews and extracted text will appear here when processing completes.
              This page refreshes automatically.
            </p>
          </div>
        </Card>
      )}

      {doc.pages.length > 1 && (
        <div className="mb-6 flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-muted-foreground mr-1">Page:</span>
          {doc.pages.map((page) => (
            <button
              key={page.pageNumber}
              type="button"
              onClick={() => scrollToPage(page.pageNumber)}
              className="inline-flex items-center justify-center h-7 min-w-[2rem] px-2 rounded-sm text-xs border border-border bg-background hover:bg-muted transition-colors"
            >
              {page.pageNumber}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-8">
        {doc.pages.map((page) => (
          <Card key={page.pageNumber} className="p-4">
            <PageSection
              docId={doc.id}
              page={page}
              sourceType={doc.sourceType}
              canEdit={false}
              lazyLoad={doc.sourceType === 'image'}
            />
          </Card>
        ))}
      </div>

      <div className="mt-8 pb-8">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2"
          onClick={() => navigate(backPath)}
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          {t('knowledge.backToList')}
        </Button>
      </div>
    </main>
  );
}
