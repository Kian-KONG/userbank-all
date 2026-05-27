import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useKnowledgeStore } from '@/stores/knowledge';
import { FileCard, FileCardSkeleton } from './FileCard';
import { FileUpload } from './FileUpload';
import { ErrorMessage } from '@/components/ErrorMessage';

export function KnowledgeContainer() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { files, status, error, uploadProgress, fetchFiles, uploadFile, deleteFile } = useKnowledgeStore();
  const isLoading = status === 'loading';
  const isUploading = status === 'uploading';

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  const handleUpload = async (file: File) => {
    await uploadFile(file);
  };

  return (
    <div className="space-y-6">
      {error && <ErrorMessage message={error} />}

      <FileUpload
        onUpload={handleUpload}
        uploading={isUploading}
        progress={uploadProgress}
      />

      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <FileCardSkeleton key={i} />
          ))}
        </div>
      )}

      {!isLoading && files.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-muted-foreground text-lg font-medium mb-2">
            {t('knowledge.emptyTitle')}
          </p>
          <p className="text-sm text-muted-foreground">
            {t('knowledge.emptyDesc')}
          </p>
        </div>
      )}

      <div className="divide-y divide-[#c3c3c4]">
        {files.map((file) => (
          <FileCard
            key={file.id}
            file={file}
            onDelete={deleteFile}
            onClick={file.status === 'ready' ? () => navigate(`/knowledge/chunks/${file.id}`) : undefined}
          />
        ))}
      </div>
    </div>
  );
}
