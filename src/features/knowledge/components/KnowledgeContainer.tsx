import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { getErrorMessage } from '@/lib/errors';
import {
  useDeleteKnowledgeFileMutation,
  useKnowledgeFilesQuery,
} from '@/features/knowledge/hooks/useKnowledgeQueries';
import { FileCard, FileCardSkeleton } from './FileCard';
import { ErrorMessage } from '@/components/ErrorMessage';

export function KnowledgeContainer() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const filesQuery = useKnowledgeFilesQuery();
  const deleteFileMutation = useDeleteKnowledgeFileMutation();
  const files = filesQuery.data ?? [];
  const isLoading = filesQuery.isPending && files.length === 0;
  const error = deleteFileMutation.error
    ? getErrorMessage(deleteFileMutation.error, 'Failed to delete the file.')
    : filesQuery.error
      ? getErrorMessage(filesQuery.error, 'Failed to load files.')
      : null;

  const showEmpty = !isLoading && files.length === 0;
  const showList = files.length > 0;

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
              onDelete={(id) => deleteFileMutation.mutateAsync(id)}
              onClick={file.status === 'ready' ? () => navigate(`/knowledge/chunks/${file.id}`) : undefined}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
