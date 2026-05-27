import { useTranslation } from 'react-i18next';
import type { KnowledgeFile } from '../../../types/knowledge';
import { Card } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Skeleton } from '../../../components/ui/skeleton';
import { FileText, Trash2, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { cn } from '../../../lib/utils';

interface Props {
  file: KnowledgeFile;
  onDelete: (id: string) => void;
  onClick?: () => void;
}

export function FileCard({ file, onDelete, onClick }: Props) {
  const { t } = useTranslation();
  const isProcessing = file.status === 'uploading' || file.status === 'processing';

  const statusIcons: Record<KnowledgeFile['status'], React.ReactNode> = {
    uploading: <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />,
    processing: <Loader2 className="h-4 w-4 animate-spin text-foreground/60" />,
    ready: <CheckCircle2 className="h-4 w-4 text-foreground" />,
    error: <AlertCircle className="h-4 w-4 text-destructive" />,
  };

  const statusLabels: Record<KnowledgeFile['status'], string> = {
    uploading: t('knowledge.status.uploading'),
    processing: t('knowledge.status.processing'),
    ready: t('knowledge.status.ready'),
    error: t('knowledge.status.error'),
  };

  const statusVariants: Record<KnowledgeFile['status'], 'secondary' | 'default' | 'destructive'> = {
    uploading: 'secondary',
    processing: 'secondary',
    ready: 'default',
    error: 'destructive',
  };

  return (
    <Card className={cn(onClick && 'cursor-pointer hover:bg-accent/30 transition-colors')} onClick={onClick}>
      <div className="flex items-center gap-4 px-4 py-3">
        <div className="shrink-0">
          {file.type.startsWith('image/') ? (
            <img
              src={file.url}
              alt={file.name}
              className="h-10 w-10 rounded object-cover"
            />
          ) : file.type.startsWith('video/') ? (
            <video src={file.url} className="h-10 w-10 rounded object-cover" />
          ) : (
            <div className="h-10 w-10 rounded border border-border flex items-center justify-center">
              <FileText className="h-5 w-5 text-muted-foreground" />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{file.name}</p>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xs text-muted-foreground">{formatSize(file.size)}</span>
            <Badge variant={statusVariants[file.status]} className="text-[10px] h-5 gap-1">
              {statusIcons[file.status]}
              {statusLabels[file.status]}
            </Badge>
          </div>
          {file.summary && file.status === 'ready' && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{file.summary}</p>
          )}
        </div>

        <Button
          variant="ghost"
          size="icon"
          className="shrink-0"
          disabled={isProcessing}
          onClick={(e) => { e.stopPropagation(); onDelete(file.id); }}
          aria-label={t('knowledge.deleteAria', { name: file.name })}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </div>
    </Card>
  );
}

export function FileCardSkeleton() {
  return (
    <Card className="flex items-center gap-4 px-4 py-3">
      <Skeleton className="h-10 w-10 rounded shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-24" />
      </div>
      <Skeleton className="h-8 w-8 rounded" />
    </Card>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
