import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useKnowledgeStore } from '@/stores/knowledge';
import { FileCard, FileCardSkeleton } from './FileCard';
import { ErrorMessage } from '@/components/ErrorMessage';

export function KnowledgeContainer() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { files, status, initialized, error, fetchFiles, deleteFile } = useKnowledgeStore();

  const isLoading = !initialized || status === 'loading';
  const showEmpty = initialized && status !== 'loading' && files.length === 0;
  const showList = files.length > 0;

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  return (
    <div>
      {error && (
        <div className="mb-4">
          <ErrorMessage message={error} />
        </div>
      )}

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <FileCardSkeleton key={i} />
          ))}
        </div>
      ) : showEmpty ? (
        <div className="py-16 text-center">
          <p className="text-muted-foreground text-lg font-medium mb-2">
            {t('knowledge.emptyTitle')}
          </p>
        </div>
      ) : showList ? (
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
      ) : null}
    </div>
  );
}
