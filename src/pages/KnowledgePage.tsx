import { useTranslation } from 'react-i18next';
import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as pdfjsLib from 'pdfjs-dist';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Skeleton } from '../components/ui/skeleton';
import { ErrorMessage } from '../components/ErrorMessage';
import { useCanUploadFiles } from '../features/auth/hooks/useOrgFeatures';
import { useAuthStore } from '../stores/auth';
import { knowledgeClient } from '../services/knowledge-client';
import { getErrorMessage } from '../lib/errors';
import { canManageKnowledgeDocument, isLegacyOrphanDocument } from '../lib/knowledge-document';
import type { KnowledgeDocument } from '../types/knowledge';
import {
  Upload,
  Loader2,
  Lock,
  Trash2,
  CheckCircle2,
  AlertCircle,
  FileText,
  Image as ImageIcon,
  X,
  CircleStop,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://unpkg.com/pdfjs-dist@6.0.227/build/pdf.worker.min.mjs';

type Tab = 'text' | 'image';

const TEXT_UPLOAD_ACCEPT = '.txt,.md,.html,.htm,.csv,.json';
const TEXT_UPLOAD_EXTENSIONS = new Set(['txt', 'md', 'html', 'htm', 'csv', 'json']);
const MAX_PDF_PAGES = 100;

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function isAllowedTextFile(file: File): boolean {
  if (isPdfFile(file)) return false;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_UPLOAD_EXTENSIONS.has(ext);
}

function sourceTypeLabel(doc: KnowledgeDocument): string {
  if (doc.sourceType === 'image') {
    return doc.filename.toLowerCase().endsWith('.pdf') ? 'PDF' : 'Image';
  }
  return 'Text';
}

interface RenderedPage {
  pageNumber: number;
  blob: Blob;
  dataUrl: string;
}

export function KnowledgePage() {
  const { t } = useTranslation();
  const canUploadFiles = useCanUploadFiles();
  const currentUserSub = useAuthStore((s) => s.profile?.sub);
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<Tab>('text');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [renderedPages, setRenderedPages] = useState<RenderedPage[]>([]);
  const [renderingPdf, setRenderingPdf] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const textInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const activeTaskIdRef = useRef<string | null>(null);
  const uploadCancelledRef = useRef(false);

  // Document list query
  const docsQuery = useQuery({
    queryKey: ['knowledge-documents'],
    queryFn: () => knowledgeClient.listDocuments(),
    refetchInterval: 5000,
  });

  const documents = docsQuery.data ?? [];

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => knowledgeClient.deleteDocument(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-documents'] });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => knowledgeClient.cancelDocument(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-documents'] });
    },
  });

  const resetUploadState = useCallback(() => {
    setUploadProgress(null);
    setUploadError(null);
    activeTaskIdRef.current = null;
    uploadAbortRef.current = null;
  }, []);

  // Text upload mutation
  const textUploadMutation = useMutation({
    mutationFn: async (file: File) => {
      uploadCancelledRef.current = false;
      uploadAbortRef.current = new AbortController();
      const signal = uploadAbortRef.current.signal;

      const { taskId } = await knowledgeClient.uploadText(file, setUploadProgress, signal);
      activeTaskIdRef.current = taskId;

      const status = await knowledgeClient.pollStatus(taskId, setUploadProgress, signal);
      activeTaskIdRef.current = null;

      if (status.status === 'cancelled') {
        throw new DOMException('Upload cancelled', 'AbortError');
      }
      if (status.status === 'failed') {
        throw new Error(status.errorMessage ?? 'Document processing failed.');
      }
      return status;
    },
    onSuccess: () => {
      setSelectedFile(null);
      resetUploadState();
      if (textInputRef.current) textInputRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['knowledge-documents'] });
    },
    onError: (error) => {
      if (uploadCancelledRef.current || (error instanceof DOMException && error.name === 'AbortError')) {
        resetUploadState();
        return;
      }
      setUploadError(getErrorMessage(error, t('errors.knowledgeUpload')));
      resetUploadState();
    },
  });

  // Image upload mutation
  const imageUploadMutation = useMutation({
    mutationFn: async ({ pages, filename }: { pages: RenderedPage[]; filename: string }) => {
      uploadCancelledRef.current = false;
      uploadAbortRef.current = new AbortController();
      const signal = uploadAbortRef.current.signal;

      const files = pages.map((p) => ({
        pageNumber: p.pageNumber,
        file: new File([p.blob], `page_${p.pageNumber}.png`, { type: 'image/png' }),
      }));
      const { taskId } = await knowledgeClient.uploadImagePages(files, filename, setUploadProgress, signal);
      activeTaskIdRef.current = taskId;

      const status = await knowledgeClient.pollStatus(taskId, setUploadProgress, signal);
      activeTaskIdRef.current = null;

      if (status.status === 'cancelled') {
        throw new DOMException('Upload cancelled', 'AbortError');
      }
      if (status.status === 'failed') {
        throw new Error(status.errorMessage ?? 'Document processing failed.');
      }
      return status;
    },
    onSuccess: () => {
      setSelectedFile(null);
      setRenderedPages([]);
      resetUploadState();
      if (imageInputRef.current) imageInputRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['knowledge-documents'] });
    },
    onError: (error) => {
      if (uploadCancelledRef.current || (error instanceof DOMException && error.name === 'AbortError')) {
        resetUploadState();
        return;
      }
      setUploadError(getErrorMessage(error, t('errors.knowledgeUpload')));
      resetUploadState();
    },
  });

  const handleCancelActiveUpload = useCallback(async () => {
    uploadCancelledRef.current = true;
    uploadAbortRef.current?.abort();

    const taskId = activeTaskIdRef.current;
    if (taskId) {
      try {
        await knowledgeClient.cancelDocument(taskId);
        queryClient.invalidateQueries({ queryKey: ['knowledge-documents'] });
      } catch (err) {
        setUploadError(getErrorMessage(err, 'Failed to cancel upload.'));
      }
    }

    textUploadMutation.reset();
    imageUploadMutation.reset();
    resetUploadState();
  }, [queryClient, resetUploadState]);

  const isUploading = textUploadMutation.isPending || imageUploadMutation.isPending;

  // Handle text file selection
  const handleTextFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    setUploadError(null);

    if (isPdfFile(file)) {
      setSelectedFile(null);
      setUploadError('PDF files must be uploaded via the Image Entry tab.');
      if (textInputRef.current) textInputRef.current.value = '';
      return;
    }

    if (!isAllowedTextFile(file)) {
      setSelectedFile(null);
      setUploadError('Unsupported file type. Use .txt, .md, .html, .csv, or .json.');
      if (textInputRef.current) textInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);
  };

  // Handle PDF selection and page rendering
  const handlePdfFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    setSelectedFile(file);
    setRenderedPages([]);
    setPdfError(null);
    setUploadError(null);

    if (file.type !== 'application/pdf') {
      setPdfError('Please select a PDF file.');
      return;
    }

    setRenderingPdf(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

      if (pdf.numPages > MAX_PDF_PAGES) {
        setSelectedFile(null);
        setRenderedPages([]);
        setPdfError(
          `Maximum ${MAX_PDF_PAGES} pages allowed. This PDF has ${pdf.numPages} pages.`,
        );
        if (imageInputRef.current) imageInputRef.current.value = '';
        return;
      }

      const pages: RenderedPage[] = [];

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 0.5 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvas, viewport }).promise;

        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((b) => {
            if (b) resolve(b);
            else reject(new Error('Failed to create page blob'));
          }, 'image/png');
        });

        const dataUrl = canvas.toDataURL('image/png');
        pages.push({ pageNumber: i, blob, dataUrl });
      }

      setRenderedPages(pages);
    } catch (err) {
      setPdfError(getErrorMessage(err, 'Failed to render PDF pages.'));
    } finally {
      setRenderingPdf(false);
    }
  };

  // Clear state on tab switch
  const switchTab = useCallback((tab: Tab) => {
    setActiveTab(tab);
    setSelectedFile(null);
    setRenderedPages([]);
    setUploadError(null);
    setPdfError(null);
    setUploadProgress(null);
    if (textInputRef.current) textInputRef.current.value = '';
    if (imageInputRef.current) imageInputRef.current.value = '';
  }, []);

  const handleTextUpload = () => {
    if (!selectedFile) return;
    setUploadError(null);
    textUploadMutation.mutate(selectedFile);
  };

  const handleImageUpload = () => {
    if (!selectedFile || renderedPages.length === 0 || renderedPages.length > MAX_PDF_PAGES) return;
    setUploadError(null);
    imageUploadMutation.mutate({
      pages: renderedPages,
      filename: selectedFile.name,
    });
  };

  const listError = docsQuery.error
    ? getErrorMessage(docsQuery.error, 'Failed to load documents.')
    : deleteMutation.error
      ? getErrorMessage(deleteMutation.error, 'Failed to delete the document.')
      : cancelMutation.error
        ? getErrorMessage(cancelMutation.error, 'Failed to cancel indexing.')
        : null;

  const displayError = uploadError || listError;

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-[1.25rem] font-bold">Knowledge Base</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload text or image-based documents to your knowledge base.
        </p>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex gap-1 border-b border-border">
        <button
          onClick={() => switchTab('text')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'text'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <FileText className="h-4 w-4 inline mr-1.5" />
          Text Entry
        </button>
        <button
          onClick={() => switchTab('image')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'image'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <ImageIcon className="h-4 w-4 inline mr-1.5" />
          Image Entry
        </button>
      </div>

      {/* Upload Area */}
      <Card className="p-6 mb-6">
        {activeTab === 'text' ? (
          /* Text Entry Tab */
          <div className="space-y-4">
            <div
              onClick={() => textInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
                !canUploadFiles
                  ? 'border-muted-foreground/20 bg-muted/30 cursor-not-allowed'
                  : selectedFile
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-muted-foreground/25 hover:border-primary/40 hover:bg-muted/30'
              }`}
            >
              <input
                ref={textInputRef}
                type="file"
                accept={TEXT_UPLOAD_ACCEPT}
                onChange={handleTextFileChange}
                className="hidden"
                disabled={!canUploadFiles}
              />
              {selectedFile ? (
                <div>
                  <FileText className="h-8 w-8 mx-auto mb-2 text-primary" />
                  <p className="text-sm font-medium">{selectedFile.name}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
              ) : (
                <div>
                  <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    {canUploadFiles
                      ? 'Click to select a text file, or drag and drop'
                      : t('knowledge.uploadDisabled')}
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                Supports .txt, .md, .html, .csv, .json files
              </span>
              <Button
                size="sm"
                disabled={!selectedFile || !canUploadFiles || isUploading}
                onClick={handleTextUpload}
              >
                {!canUploadFiles ? (
                  <>
                    <Lock className="h-4 w-4 mr-1.5" />
                    {t('knowledge.uploadDisabled')}
                  </>
                ) : isUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    {t('knowledge.uploading')}
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4 mr-1.5" />
                    Upload
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : (
          /* Image Entry Tab */
          <div className="space-y-4">
            <div
              onClick={() => imageInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
                !canUploadFiles
                  ? 'border-muted-foreground/20 bg-muted/30 cursor-not-allowed'
                  : selectedFile
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-muted-foreground/25 hover:border-primary/40 hover:bg-muted/30'
              }`}
            >
              <input
                ref={imageInputRef}
                type="file"
                accept=".pdf"
                onChange={handlePdfFileChange}
                className="hidden"
                disabled={!canUploadFiles}
              />
              {selectedFile ? (
                <div>
                  <FileText className="h-8 w-8 mx-auto mb-2 text-primary" />
                  <p className="text-sm font-medium">{selectedFile.name}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
              ) : (
                <div>
                  <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    {canUploadFiles
                      ? 'Click to select a PDF file'
                      : t('knowledge.uploadDisabled')}
                  </p>
                </div>
              )}
            </div>

            {pdfError && <ErrorMessage message={pdfError} />}

            {/* Rendered page thumbnails */}
            {renderingPdf && (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                <span className="text-sm text-muted-foreground">Rendering pages...</span>
              </div>
            )}

            {renderedPages.length > 0 && (
              <div>
                <p className="text-sm font-medium mb-3">
                  {renderedPages.length} page{renderedPages.length !== 1 ? 's' : ''} rendered
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {renderedPages.map((page) => (
                    <div
                      key={page.pageNumber}
                      className="relative border rounded-lg overflow-hidden bg-muted/30"
                    >
                      <img
                        src={page.dataUrl}
                        alt={`Page ${page.pageNumber}`}
                        className="w-full h-auto"
                      />
                      <span className="absolute bottom-0 right-0 bg-background/80 text-xs px-1.5 py-0.5 rounded-tl">
                        {page.pageNumber}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                PDF files only
              </span>
              <Button
                size="sm"
                disabled={
                  !selectedFile ||
                  renderedPages.length === 0 ||
                  renderedPages.length > MAX_PDF_PAGES ||
                  !canUploadFiles ||
                  isUploading
                }
                onClick={handleImageUpload}
                title={
                  renderedPages.length > MAX_PDF_PAGES
                    ? `Maximum ${MAX_PDF_PAGES} pages allowed`
                    : undefined
                }
              >
                {!canUploadFiles ? (
                  <>
                    <Lock className="h-4 w-4 mr-1.5" />
                    {t('knowledge.uploadDisabled')}
                  </>
                ) : isUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    {t('knowledge.uploading')}
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4 mr-1.5" />
                    Upload {renderedPages.length > 0 ? `${renderedPages.length} Pages` : ''}
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Upload progress bar */}
        {isUploading && uploadProgress !== null && (
          <div className="mt-3 space-y-2">
            <div className="h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300 rounded-full"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleCancelActiveUpload()}
              >
                <CircleStop className="h-4 w-4 mr-1.5" />
                Cancel upload
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Error display */}
      {displayError && (
        <div className="mb-4">
          <ErrorMessage message={displayError} />
        </div>
      )}

      {/* Document List */}
      <div>
        <h2 className="text-sm font-semibold text-muted-foreground mb-3 ml-1">
          Documents ({documents.length})
        </h2>

        {docsQuery.isPending && documents.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="flex items-center gap-4 h-[66px]">
                <Skeleton className="h-10 w-10 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-8 w-8 rounded" />
              </Card>
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-muted-foreground text-lg font-medium mb-2">
              {t('knowledge.emptyTitle')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#c3c3c4]">
            {documents.map((doc) => (
              <DocumentRow
                key={doc.id}
                document={doc}
                currentUserSub={currentUserSub}
                onCancel={(id) => cancelMutation.mutate(id)}
                onDelete={(id) => deleteMutation.mutate(id)}
                isCancelling={cancelMutation.isPending && cancelMutation.variables === doc.id}
                isDeleting={deleteMutation.isPending && deleteMutation.variables === doc.id}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

interface DocumentRowProps {
  document: KnowledgeDocument;
  currentUserSub: string | null | undefined;
  onCancel: (id: string) => void;
  onDelete: (id: string) => void;
  isCancelling: boolean;
  isDeleting: boolean;
}

function DocumentRow({
  document: doc,
  currentUserSub,
  onCancel,
  onDelete,
  isCancelling,
  isDeleting,
}: DocumentRowProps) {
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canManage = canManageKnowledgeDocument(doc, currentUserSub);
  const isIndexing = doc.status === 'pending' || doc.status === 'processing';
  const isOrphan = isLegacyOrphanDocument(doc);
  const canCancel = canManage && isIndexing;
  const canDelete = canManage && (!isIndexing || isOrphan);

  const statusIcons: Record<KnowledgeDocument['status'], React.ReactNode> = {
    pending: <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />,
    processing: <Loader2 className="h-4 w-4 animate-spin text-foreground/60" />,
    completed: <CheckCircle2 className="h-4 w-4 text-foreground" />,
    failed: <AlertCircle className="h-4 w-4 text-destructive" />,
    cancelled: <CircleStop className="h-4 w-4 text-muted-foreground" />,
  };

  const statusLabels: Record<KnowledgeDocument['status'], string> = {
    pending: 'Pending',
    processing: 'Processing',
    completed: 'Ready',
    failed: 'Error',
    cancelled: 'Cancelled',
  };

  const statusVariants: Record<KnowledgeDocument['status'], 'secondary' | 'default' | 'destructive'> = {
    pending: 'secondary',
    processing: 'secondary',
    completed: 'default',
    failed: 'destructive',
    cancelled: 'secondary',
  };

  return (
    <Card className="bg-background">
      <div className="flex items-center gap-4 min-h-[66px] px-4 py-2">
        <button
          type="button"
          className="flex flex-1 items-center gap-4 min-w-0 text-left"
          onClick={() => navigate(`/knowledge/documents/${doc.id}`)}
        >
          <div className="shrink-0 flex items-center justify-center h-10 w-10">
            {doc.sourceType === 'image' ? (
              <ImageIcon className="h-8 w-8 text-muted-foreground" />
            ) : (
              <FileText className="h-8 w-8 text-muted-foreground" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{doc.filename}</p>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <Badge variant="outline" className="text-[10px] h-5">
                {sourceTypeLabel(doc)}
              </Badge>
              {doc.pageCount != null && (
                <span className="text-xs text-muted-foreground">
                  {doc.pageCount} page{doc.pageCount !== 1 ? 's' : ''}
                </span>
              )}
              <span className="text-xs text-muted-foreground">{formatSize(doc.size)}</span>
              <Badge variant={statusVariants[doc.status]} className="text-[10px] h-5 gap-1">
                {statusIcons[doc.status]}
                {statusLabels[doc.status]}
              </Badge>
            </div>
            {doc.errorMsg && doc.status === 'failed' && (
              <p className="text-xs text-destructive mt-1 line-clamp-1">{doc.errorMsg}</p>
            )}
            {doc.status === 'cancelled' && (
              <p className="text-xs text-muted-foreground mt-1">
                Indexing was cancelled. You can delete this document when ready.
              </p>
            )}
            {isOrphan && isIndexing && (
              <p className="text-xs text-muted-foreground mt-1">
                Legacy group upload with no owner. Any org member can cancel or delete it.
              </p>
            )}
          </div>
        </button>

        {canCancel ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            disabled={isCancelling}
            onClick={() => onCancel(doc.id)}
          >
            {isCancelling ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <CircleStop className="h-4 w-4 mr-1" />
                Cancel
              </>
            )}
          </Button>
        ) : null}

        {canDelete ? (
          confirmDelete ? (
            <div className="flex items-center gap-1 shrink-0 max-w-[280px]">
              <span className="text-xs text-destructive font-medium line-clamp-3">
                {isOrphan && isIndexing
                  ? `Delete legacy document "${doc.filename}"? This will stop indexing and cannot be undone.`
                  : `Delete "${doc.filename}"? This cannot be undone.`}
              </span>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isDeleting}
                onClick={() => {
                  onDelete(doc.id);
                  setConfirmDelete(false);
                }}
              >
                Delete
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setConfirmDelete(false)}
                aria-label="Cancel delete"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0"
              disabled={isDeleting}
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${doc.filename}`}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          )
        ) : null}
      </div>
    </Card>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}