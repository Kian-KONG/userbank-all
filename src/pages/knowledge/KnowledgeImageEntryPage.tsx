import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorMessage } from '@/components/ErrorMessage';
import { KnowledgeDocumentList } from '@/features/knowledge/components/KnowledgeDocumentList';
import { useKnowledgeDocumentMutations } from '@/features/knowledge/hooks/useKnowledgeDocumentMutations';
import { useKnowledgeDocuments } from '@/features/knowledge/hooks/useKnowledgeDocuments';
import { useCanUploadFiles } from '@/features/auth/hooks/useOrgFeatures';
import { useAuthStore } from '@/stores/auth';
import { knowledgeClient } from '@/services/knowledge-client';
import { getErrorMessage } from '@/lib/errors';
import {
  isLegacyPptFile,
  isPdfFile,
  isPptxFile,
  renderImageDocumentPages,
  MAX_IMAGE_DOCUMENT_PAGES,
  type RenderedPage,
} from '@/lib/render-document-pages';
import { ROUTES } from '@/constants';
import { CircleStop, FileText, Loader2, Lock, Upload } from 'lucide-react';

const IMAGE_DOCUMENT_ACCEPT = '.pdf,.ppt,.pptx';

export function KnowledgeImageEntryPage() {
  const { t } = useTranslation();
  const canUploadFiles = useCanUploadFiles();
  const currentUserSub = useAuthStore((s) => s.profile?.sub);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [renderedPages, setRenderedPages] = useState<RenderedPage[]>([]);
  const [renderingPages, setRenderingPages] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const activeTaskIdRef = useRef<string | null>(null);
  const uploadCancelledRef = useRef(false);

  const docsQuery = useKnowledgeDocuments('image');
  const documents = docsQuery.data ?? [];
  const { deleteMutation, cancelMutation, invalidate } = useKnowledgeDocumentMutations('image');

  const resetUploadState = useCallback(() => {
    setUploadProgress(null);
    setUploadError(null);
    activeTaskIdRef.current = null;
    uploadAbortRef.current = null;
  }, []);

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
      invalidate();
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
        invalidate();
      } catch (err) {
        setUploadError(getErrorMessage(err, 'Failed to cancel upload.'));
      }
    }

    imageUploadMutation.reset();
    resetUploadState();
  }, [imageUploadMutation, invalidate, resetUploadState]);

  const handleImageDocumentFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    setSelectedFile(file);
    setRenderedPages([]);
    setRenderError(null);
    setUploadError(null);

    if (isLegacyPptFile(file)) {
      setRenderError('Legacy .ppt format is not supported. Please save as .pptx and try again.');
      return;
    }

    if (!isPdfFile(file) && !isPptxFile(file)) {
      setRenderError('Please select a PDF or PowerPoint (.pptx) file.');
      return;
    }

    setRenderingPages(true);
    try {
      const pages = await renderImageDocumentPages(file);
      setRenderedPages(pages);
    } catch (err) {
      setRenderError(getErrorMessage(err, 'Failed to render document pages.'));
    } finally {
      setRenderingPages(false);
    }
  };

  const handleImageUpload = () => {
    if (!selectedFile || renderedPages.length === 0 || renderedPages.length > MAX_IMAGE_DOCUMENT_PAGES) return;
    setUploadError(null);
    imageUploadMutation.mutate({
      pages: renderedPages,
      filename: selectedFile.name,
    });
  };

  const listError = docsQuery.error
    ? getErrorMessage(docsQuery.error, 'Failed to load image documents.')
    : deleteMutation.error
      ? getErrorMessage(deleteMutation.error, 'Failed to delete the document.')
      : cancelMutation.error
        ? getErrorMessage(cancelMutation.error, 'Failed to cancel indexing.')
        : null;

  const displayError = uploadError || listError;
  const isUploading = imageUploadMutation.isPending;

  return (
    <>
      <Card className="p-6 mb-6">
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
              accept={IMAGE_DOCUMENT_ACCEPT}
              onChange={handleImageDocumentFileChange}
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
                    ? 'Click to select a PDF or PowerPoint (.pptx) file'
                    : t('knowledge.uploadDisabled')}
                </p>
              </div>
            )}
          </div>

          {renderError && <ErrorMessage message={renderError} />}

          {renderingPages && (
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
              PDF and PowerPoint (.pptx) files
            </span>
            <Button
              size="sm"
              disabled={
                !selectedFile ||
                renderedPages.length === 0 ||
                renderedPages.length > MAX_IMAGE_DOCUMENT_PAGES ||
                !canUploadFiles ||
                isUploading
              }
              onClick={handleImageUpload}
              title={
                renderedPages.length > MAX_IMAGE_DOCUMENT_PAGES
                  ? `Maximum ${MAX_IMAGE_DOCUMENT_PAGES} pages allowed`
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

      {displayError && (
        <div className="mb-4">
          <ErrorMessage message={displayError} />
        </div>
      )}

      <KnowledgeDocumentList
        title="PDF & presentation documents"
        documents={documents}
        isLoading={docsQuery.isPending}
        emptyTitle={t('knowledge.emptyImageTitle', 'No PDF or presentation documents yet. Upload a file above.')}
        currentUserSub={currentUserSub}
        onCancel={(id) => cancelMutation.mutate(id)}
        onDelete={(id) => deleteMutation.mutate(id)}
        cancellingId={cancelMutation.isPending ? cancelMutation.variables : undefined}
        deletingId={deleteMutation.isPending ? deleteMutation.variables : undefined}
      />

      <p className="mt-6 text-xs text-muted-foreground">
        Upload plain text files in{' '}
        <Link to={ROUTES.KNOWLEDGE_TEXT} className="text-primary underline-offset-2 hover:underline">
          Text Entry
        </Link>
        .
      </p>
    </>
  );
}
