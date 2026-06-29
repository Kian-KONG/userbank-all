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
  isSupportedImageDocument,
} from '@/lib/document-upload-utils';
import { ROUTES } from '@/constants';
import { CheckCircle2, FileText, Loader2, Lock, Upload, X } from 'lucide-react';

const IMAGE_DOCUMENT_ACCEPT = '.pdf,.pptx';
const MAX_BATCH_FILES = 20;

export function KnowledgeImageEntryPage() {
  const { t } = useTranslation();
  const canUploadFiles = useCanUploadFiles();
  const currentUserSub = useAuthStore((s) => s.profile?.sub);

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);

  const docsQuery = useKnowledgeDocuments('image');
  const documents = docsQuery.data ?? [];
  const { deleteMutation, cancelMutation, retryMutation, invalidate } = useKnowledgeDocumentMutations('image');

  const documentUploadMutation = useMutation({
    mutationFn: (files: File[]) => knowledgeClient.uploadDocuments(files),
    onSuccess: (result) => {
      const queued = result.tasks.length;
      const rejected = result.rejected.length;
      setSelectedFiles([]);
      setValidationError(null);
      setUploadError(null);
      if (imageInputRef.current) imageInputRef.current.value = '';

      if (queued > 0 && rejected === 0) {
        setUploadSuccess(
          queued === 1
            ? t('knowledge.documentQueuedSingle', 'Document queued for processing. You can leave this page.')
            : t('knowledge.documentQueuedBatch', '{{count}} documents queued for processing. You can leave this page.', { count: queued }),
        );
      } else if (queued > 0) {
        setUploadSuccess(
          t('knowledge.documentQueuedPartial', '{{queued}} queued, {{rejected}} failed.', { queued, rejected }),
        );
      }
      if (rejected > 0 && queued === 0) {
        setUploadError(result.rejected.map((r) => `${r.filename}: ${r.error}`).join('\n'));
      } else if (rejected > 0) {
        setUploadError(result.rejected.map((r) => `${r.filename}: ${r.error}`).join('\n'));
      }

      invalidate();
    },
    onError: (error) => {
      setUploadSuccess(null);
      setUploadError(getErrorMessage(error, t('errors.knowledgeUpload')));
    },
  });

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
              <span>{uploadSuccess}</span>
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
