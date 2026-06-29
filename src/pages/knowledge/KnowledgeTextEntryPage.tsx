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
import { isPdfFile, isPptxFile } from '@/lib/document-upload-utils';
import { ROUTES } from '@/constants';
import { CircleStop, FileText, Loader2, Lock, Upload } from 'lucide-react';

const TEXT_UPLOAD_ACCEPT = '.txt,.md,.html,.htm,.csv,.json';
const TEXT_UPLOAD_EXTENSIONS = new Set(['txt', 'md', 'html', 'htm', 'csv', 'json']);

function isAllowedTextFile(file: File): boolean {
  if (isPdfFile(file) || isPptxFile(file)) return false;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_UPLOAD_EXTENSIONS.has(ext);
}

export function KnowledgeTextEntryPage() {
  const { t } = useTranslation();
  const canUploadFiles = useCanUploadFiles();
  const currentUserSub = useAuthStore((s) => s.profile?.sub);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const textInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const activeTaskIdRef = useRef<string | null>(null);
  const uploadCancelledRef = useRef(false);

  const docsQuery = useKnowledgeDocuments('text');
  const documents = docsQuery.data ?? [];
  const { deleteMutation, cancelMutation, invalidate } = useKnowledgeDocumentMutations('text');

  const resetUploadState = useCallback(() => {
    setUploadProgress(null);
    setUploadError(null);
    activeTaskIdRef.current = null;
    uploadAbortRef.current = null;
  }, []);

  const textUploadMutation = useMutation({
    mutationFn: async (file: File) => {
      uploadCancelledRef.current = false;
      uploadAbortRef.current = new AbortController();
      const signal = uploadAbortRef.current.signal;
      setUploadNotice(null);

      const contentHash = await sha256HexFromFile(file);
      const localDuplicate = findDuplicateDocumentInList(contentHash, documents);
      if (localDuplicate) {
        const reason = localDuplicate.status === 'completed' ? 'completed' : 'in_progress';
        return {
          skipped: true as const,
          message: duplicateSkipMessage(reason),
        };
      }

      const upload = await knowledgeClient.uploadText(file, setUploadProgress, signal);
      if (upload.skipped) {
        return { skipped: true as const, message: upload.message };
      }

      activeTaskIdRef.current = upload.taskId;
      const status = await knowledgeClient.pollStatus(upload.taskId, setUploadProgress, signal);
      activeTaskIdRef.current = null;

      if (status.status === 'cancelled') {
        throw new DOMException('Upload cancelled', 'AbortError');
      }
      if (status.status === 'failed') {
        throw new Error(status.errorMessage ?? 'Document processing failed.');
      }
      return status;
    },
    onSuccess: (result) => {
      setSelectedFile(null);
      resetUploadState();
      if (textInputRef.current) textInputRef.current.value = '';
      if ('skipped' in result && result.skipped) {
        setUploadNotice(result.message);
      }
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

    textUploadMutation.reset();
    resetUploadState();
  }, [invalidate, resetUploadState, textUploadMutation]);

  const handleTextFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    setUploadError(null);
    setUploadNotice(null);

    if (isPdfFile(file) || isPptxFile(file)) {
      setSelectedFile(null);
      setUploadError('PDF and PowerPoint files must be uploaded via Image Entry.');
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

  const handleTextUpload = () => {
    if (!selectedFile) return;
    setUploadError(null);
    setUploadNotice(null);
    textUploadMutation.mutate(selectedFile);
  };

  const listError = docsQuery.error
    ? getErrorMessage(docsQuery.error, 'Failed to load text documents.')
    : deleteMutation.error
      ? getErrorMessage(deleteMutation.error, 'Failed to delete the document.')
      : cancelMutation.error
        ? getErrorMessage(cancelMutation.error, 'Failed to cancel indexing.')
        : null;

  const displayError = uploadError || listError;
  const isUploading = textUploadMutation.isPending;

  return (
    <>
      <Card className="p-6 mb-6">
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

        {uploadNotice && (
          <p className="mt-3 text-sm text-muted-foreground">{uploadNotice}</p>
        )}
      </Card>

      {displayError && (
        <div className="mb-4">
          <ErrorMessage message={displayError} />
        </div>
      )}

      <KnowledgeDocumentList
        title="Text documents"
        documents={documents}
        isLoading={docsQuery.isPending}
        emptyTitle={t('knowledge.emptyTextTitle', 'No text documents yet. Upload a file above.')}
        currentUserSub={currentUserSub}
        onCancel={(id) => cancelMutation.mutate(id)}
        onDelete={(id) => deleteMutation.mutate(id)}
        cancellingId={cancelMutation.isPending ? cancelMutation.variables : undefined}
        deletingId={deleteMutation.isPending ? deleteMutation.variables : undefined}
      />

      <p className="mt-6 text-xs text-muted-foreground">
        Upload PDF or PowerPoint files in{' '}
        <Link to={ROUTES.KNOWLEDGE_IMAGE} className="text-primary underline-offset-2 hover:underline">
          Image Entry
        </Link>
        .
      </p>
    </>
  );
}
