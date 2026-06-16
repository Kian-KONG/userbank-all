import { useTranslation } from 'react-i18next';
import { useRef, useState } from 'react';
import { KnowledgeContainer } from '../features/knowledge/components/KnowledgeContainer';
import { Button } from '../components/ui/button';
import { ErrorMessage } from '../components/ErrorMessage';
import { useUploadKnowledgeFileMutation } from '../features/knowledge/hooks/useKnowledgeQueries';
import { getErrorMessage } from '../lib/errors';
import { useCanUploadFiles } from '../features/auth/hooks/useOrgFeatures';
import { Upload, Loader2, Lock } from 'lucide-react';

export function KnowledgePage() {
  const { t } = useTranslation();
  const canUploadFiles = useCanUploadFiles();
  const uploadFileMutation = useUploadKnowledgeFileMutation();
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const isUploading = uploadFileMutation.isPending;
  const inputRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadError(null);
    setUploadProgress(0);
    try {
      for (const file of Array.from(files)) {
        await uploadFileMutation.mutateAsync({
          file,
          onProgress: setUploadProgress,
        });
      }
    } catch (error) {
      setUploadError(getErrorMessage(error, t('errors.knowledgeUpload')));
    } finally {
      setUploadProgress(null);
    }
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <main className="mx-auto max-w-[960px] px-4 py-6 h-full overflow-y-auto">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-[1.25rem] font-bold">{t('knowledge.pageTitle')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('knowledge.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            onChange={handleUpload}
            className="hidden"
            id="knowledge-file-upload"
            multiple
            disabled={!canUploadFiles}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={isUploading || !canUploadFiles}
            onClick={() => inputRef.current?.click()}
            title={!canUploadFiles ? t('knowledge.uploadDisabled') : undefined}
          >
            {!canUploadFiles ? (
              <Lock className="h-4 w-4" />
            ) : isUploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {!canUploadFiles
              ? t('knowledge.uploadDisabled')
              : isUploading
                ? t('knowledge.uploading')
                : t('knowledge.uploadButton')}
          </Button>
        </div>
      </div>

      {uploadError && (
        <div className="mb-4">
          <ErrorMessage message={uploadError} />
        </div>
      )}

      {isUploading && uploadProgress !== null && (
        <div className="mb-4 space-y-1">
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-primary transition-all duration-300 rounded-full" style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      )}

      <KnowledgeContainer />
    </main>
  );
}
