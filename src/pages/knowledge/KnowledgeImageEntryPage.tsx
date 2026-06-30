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
import { sha256HexFromFile } from '@/lib/file-content-hash';
import { duplicateSkipMessage, findDuplicateDocumentInList } from '@/lib/knowledge-upload-dedup';
import {
  isLegacyPptFile,
  isSupportedImageDocument,
  MAX_DOCUMENT_UPLOAD_BYTES,
} from '@/lib/document-upload-utils';
import { ROUTES } from '@/constants';
import type { KnowledgeDocumentStatusResponse } from '@/types/knowledge';
import { CheckCircle2, CircleStop, FileText, Loader2, Lock, Upload, X } from 'lucide-react';

const IMAGE_DOCUMENT_ACCEPT = '.pdf,.pptx';
const MAX_BATCH_FILES = 20;

interface ImageUploadResult {
  tasks: Awaited<ReturnType<typeof knowledgeClient.uploadDocuments>>['tasks'];
  rejected: Awaited<ReturnType<typeof knowledgeClient.uploadDocuments>>['rejected'];
  skipped: Awaited<ReturnType<typeof knowledgeClient.uploadDocuments>>['skipped'];
  clientSkipped: string[];
  polledStatus?: KnowledgeDocumentStatusResponse;
}

export function KnowledgeImageEntryPage() {
  const { t } = useTranslation();
  const canUploadFiles = useCanUploadFiles();
  const currentUserSub = useAuthStore((s) => s.profile?.sub);

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const activeTaskIdRef = useRef<string | null>(null);
  const uploadCancelledRef = useRef(false);

  const docsQuery = useKnowledgeDocuments('image');
  const documents = docsQuery.data ?? [];
  const { deleteMutation, cancelMutation, retryMutation, invalidate } = useKnowledgeDocumentMutations('image');

  const resetUploadState = useCallback(() => {
    setUploadProgress(null);
    uploadAbortRef.current = null;
    activeTaskIdRef.current = null;
  }, []);

  const documentUploadMutation = useMutation({
    mutationFn: async (files: File[]): Promise<ImageUploadResult> => {
      uploadCancelledRef.current = false;
      uploadAbortRef.current = new AbortController();
      const signal = uploadAbortRef.current.signal;

      const hashes = await Promise.all(files.map((file) => sha256HexFromFile(file)));
      const toUpload: File[] = [];
      const clientSkipped: string[] = [];

      files.forEach((file, index) => {
        const duplicate = findDuplicateDocumentInList(hashes[index], documents);
        if (duplicate) {
          const reason = duplicate.status === 'completed' ? 'completed' : 'in_progress';
          clientSkipped.push(`${file.name}: ${duplicateSkipMessage(reason)}`);
          return;
        }
        toUpload.push(file);
      });

      if (toUpload.length === 0) {
        return { tasks: [], rejected: [], skipped: [], clientSkipped };
      }

      const result = await knowledgeClient.uploadDocuments(toUpload, setUploadProgress, signal);

      let polledStatus: KnowledgeDocumentStatusResponse | undefined;
      if (
        result.tasks.length === 1
        && result.rejected.length === 0
        && result.skipped.length === 0
      ) {
        activeTaskIdRef.current = result.tasks[0].taskId;
        polledStatus = await knowledgeClient.pollStatus(
          result.tasks[0].taskId,
          setUploadProgress,
          signal,
        );
        activeTaskIdRef.current = null;

        if (polledStatus.status === 'cancelled') {
          throw new DOMException('Upload cancelled', 'AbortError');
        }
        if (polledStatus.status === 'failed') {
          throw new Error(polledStatus.errorMessage ?? 'Document processing failed.');
        }
      }

      return { ...result, clientSkipped, polledStatus };
    },
    onSuccess: (result) => {
      const queued = result.tasks.length;
      const rejected = result.rejected.length;
      const skipped = result.skipped.length + result.clientSkipped.length;
      setSelectedFiles([]);
      setValidationError(null);
      setUploadError(null);
      resetUploadState();
      if (imageInputRef.current) imageInputRef.current.value = '';

      const messages: string[] = [];
      if (result.polledStatus?.status === 'completed') {
        messages.push(t('knowledge.documentIndexed', 'Document indexed successfully.'));
      } else if (result.polledStatus?.status === 'partial') {
        messages.push(t('knowledge.documentPartial', 'Indexing paused partway through. Use Continue in the list to resume.'));
      } else if (queued > 0) {
        messages.push(
          queued === 1
            ? t('knowledge.documentQueuedSingle', 'Document queued for processing. You can leave this page.')
            : t('knowledge.documentQueuedBatch', '{{count}} documents queued for processing. You can leave this page.', { count: queued }),
        );
      }
      if (skipped > 0) {
        const serverSkipped = result.skipped.map((item) => `${item.filename}: ${item.message}`);
        messages.push([...result.clientSkipped, ...serverSkipped].join('\n'));
      }
      if (rejected > 0) {
        setUploadError(result.rejected.map((r) => `${r.filename}: ${r.error}`).join('\n'));
      }

      if (messages.length > 0) {
        setUploadSuccess(messages.join('\n'));
      } else if (rejected === 0) {
        setUploadSuccess(t('knowledge.documentUploadComplete', 'Upload complete.'));
      }

      invalidate();
    },
    onError: (error) => {
      if (uploadCancelledRef.current || (error instanceof DOMException && error.name === 'AbortError')) {
        resetUploadState();
        return;
      }
      setUploadSuccess(null);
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

    documentUploadMutation.reset();
    resetUploadState();
  }, [documentUploadMutation, invalidate, resetUploadState]);

  const validateAndSetFiles = useCallback((files: FileList | File[]) => {
    const list = Array.from(files);
    setUploadSuccess(null);
    setUploadError(null);

    if (list.length === 0) {
      setSelectedFiles([]);
      setValidationError(null);
      return;
    }

    if (list.length > MAX_BATCH_FILES) {
      setSelectedFiles([]);
      setValidationError(
        t('knowledge.documentBatchLimit', 'Maximum {{count}} files per upload.', { count: MAX_BATCH_FILES }),
      );
      return;
    }

    const legacy = list.filter(isLegacyPptFile);
    if (legacy.length > 0) {
      setSelectedFiles([]);
      setValidationError(
        t('knowledge.legacyPptUnsupported', 'Legacy .ppt format is not supported. Save as .pptx and try again.'),
      );
      return;
    }

    const unsupported = list.filter((file) => !isSupportedImageDocument(file));
    if (unsupported.length > 0) {
      setSelectedFiles([]);
      setValidationError(
        t('knowledge.unsupportedDocumentType', 'Please select PDF or PowerPoint (.pptx) files only.'),
      );
      return;
    }

    const tooLarge = list.filter((file) => file.size > MAX_DOCUMENT_UPLOAD_BYTES);
    if (tooLarge.length > 0) {
      setSelectedFiles([]);
      setValidationError(
        t('knowledge.documentFileTooLarge', 'Each file must be 100 MB or smaller.'),
      );
      return;
    }

    setValidationError(null);
    setSelectedFiles(list);
  }, [t]);

  const handleImageDocumentFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    validateAndSetFiles(files);
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpload = () => {
    if (selectedFiles.length === 0 || !canUploadFiles) return;
    setUploadError(null);
    setUploadSuccess(null);
    documentUploadMutation.mutate(selectedFiles);
  };

  const listError = docsQuery.error
    ? getErrorMessage(docsQuery.error, 'Failed to load image documents.')
    : deleteMutation.error
      ? getErrorMessage(deleteMutation.error, 'Failed to delete the document.')
      : retryMutation.error
        ? getErrorMessage(retryMutation.error, 'Failed to retry indexing.')
      : cancelMutation.error
        ? getErrorMessage(cancelMutation.error, 'Failed to cancel indexing.')
        : null;

  const displayError = uploadError || validationError || listError;
  const isUploading = documentUploadMutation.isPending;

  return (
    <>
      <Card className="p-6 mb-6">
        <div className="space-y-4">
          <div
            onClick={() => canUploadFiles && imageInputRef.current?.click()}
            className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
              !canUploadFiles
                ? 'border-muted-foreground/20 bg-muted/30 cursor-not-allowed'
                : selectedFiles.length > 0
                  ? 'border-primary/40 bg-primary/5 cursor-pointer'
                  : 'border-muted-foreground/25 hover:border-primary/40 hover:bg-muted/30 cursor-pointer'
            }`}
          >
            <input
              ref={imageInputRef}
              type="file"
              accept={IMAGE_DOCUMENT_ACCEPT}
              multiple
              onChange={handleImageDocumentFileChange}
              className="hidden"
              disabled={!canUploadFiles}
            />
            {selectedFiles.length > 0 ? (
              <div>
                <FileText className="h-8 w-8 mx-auto mb-2 text-primary" />
                <p className="text-sm font-medium">
                  {selectedFiles.length} file{selectedFiles.length !== 1 ? 's' : ''} selected
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {t('knowledge.documentUploadHint', 'Pages will be rendered on the server after upload.')}
                </p>
              </div>
            ) : (
              <div>
                <Upload className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {canUploadFiles
                    ? t('knowledge.documentSelectPrompt', 'Click to select PDF or PowerPoint (.pptx) files')
                    : t('knowledge.uploadDisabled')}
                </p>
              </div>
            )}
          </div>

          {selectedFiles.length > 0 && (
            <ul className="space-y-2">
              {selectedFiles.map((file, index) => (
                <li
                  key={`${file.name}-${file.size}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">{file.name}</p>
                    <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0"
                    disabled={isUploading}
                    onClick={() => handleRemoveFile(index)}
                    aria-label={`Remove ${file.name}`}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {uploadSuccess && (
            <div className="flex items-start gap-2 rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-800 dark:text-green-200">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
              <span className="whitespace-pre-line">{uploadSuccess}</span>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {t('knowledge.documentFormats', 'PDF and PowerPoint (.pptx), up to {{count}} files', { count: MAX_BATCH_FILES })}
            </span>
            <Button
              size="sm"
              disabled={selectedFiles.length === 0 || !canUploadFiles || isUploading}
              onClick={handleUpload}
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
                  {selectedFiles.length > 1
                    ? t('knowledge.uploadDocuments', 'Upload {{count}} files', { count: selectedFiles.length })
                    : t('knowledge.uploadDocument', 'Upload document')}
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
            {selectedFiles.length === 1 && (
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
            )}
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
        onRetry={(id) => retryMutation.mutate(id)}
        onDelete={(id) => deleteMutation.mutate(id)}
        cancellingId={cancelMutation.isPending ? cancelMutation.variables : undefined}
        retryingId={retryMutation.isPending ? retryMutation.variables : undefined}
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
