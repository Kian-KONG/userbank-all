import { useTranslation } from 'react-i18next';
import type { KnowledgeFile } from '../../../types/knowledge';
import { Card } from '../../../components/ui/card';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Skeleton } from '../../../components/ui/skeleton';
import { Trash2, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { cn } from '../../../lib/utils';

const MV_FILE_COLORS: Record<string, string> = {
  pdf:  '#E8A87C',
  doc:  '#5BA0B2',
  docx: '#5BA0B2',
  ppt:  '#D4A0A0',
  pptx: '#D4A0A0',
  xls:  '#A8C4A2',
  xlsx: '#A8C4A2',
  txt:  '#C4B7A6',
  md:   '#C4B7A6',
  html: '#B8A9C9',
  csv:  '#D4A574',
  json: '#6B8CAB',
};

function getFileExt(name: string): string {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

function getFileColor(name: string): string {
  return MV_FILE_COLORS[getFileExt(name)] ?? '#C4B7A6';
}

function FileIcon({ name }: { name: string }) {
  const ext = getFileExt(name);
  const color = getFileColor(name);
  const S = 40;

  const shapes: Record<string, React.ReactNode> = {
    pdf: (
      <g>
        <polygon points="20,2 37,17 20,17" fill={color} opacity={0.55} />
        <polygon points="20,5 35,17 20,17" fill={color} opacity={0.8} />
        <rect x="6" y="17" width="28" height="23" rx="2" fill={color} />
        <rect x="10" y="22" width="20" height="1.5" rx="0.5" fill={color} opacity={0.3} />
        <rect x="10" y="26" width="14" height="1.5" rx="0.5" fill={color} opacity={0.2} />
        <rect x="10" y="30" width="18" height="1.5" rx="0.5" fill={color} opacity={0.25} />
        <rect x="10" y="34" width="10" height="1.5" rx="0.5" fill={color} opacity={0.15} />
        <circle cx="30" cy="10" r="3" fill={color} opacity={0.25} />
      </g>
    ),
    doc: (
      <g>
        <rect x="6" y="3" width="28" height="37" rx="2" fill={color} />
        <rect x="10" y="9" width="20" height="1.5" rx="0.5" fill={color} opacity={0.3} />
        <rect x="10" y="13" width="16" height="1.5" rx="0.5" fill={color} opacity={0.25} />
        <rect x="10" y="17" width="20" height="1.5" rx="0.5" fill={color} opacity={0.3} />
        <rect x="10" y="21" width="12" height="1.5" rx="0.5" fill={color} opacity={0.2} />
        <rect x="10" y="25" width="18" height="1.5" rx="0.5" fill={color} opacity={0.25} />
        <rect x="10" y="29" width="8" height="1.5" rx="0.5" fill={color} opacity={0.15} />
        <rect x="24" y="33" width="6" height="4" rx="0.5" fill={color} opacity={0.2} />
      </g>
    ),
    ppt: (
      <g>
        <rect x="6" y="3" width="28" height="30" rx="2" fill={color} />
        <circle cx="20" cy="17" r="7" fill={color} opacity={0.35} />
        <polygon points="17,14 17,20 25,17" fill={color} opacity={0.5} />
        <rect x="6" y="33" width="28" height="7" rx="0" fill={color} opacity={0.6} />
        <rect x="21" y="35" width="2" height="3" rx="0.3" fill={color} opacity={0.3} />
        <rect x="17" y="35" width="2" height="3" rx="0.3" fill={color} opacity={0.2} />
        <rect x="25" y="35" width="2" height="3" rx="0.3" fill={color} opacity={0.2} />
      </g>
    ),
    txt: (
      <g>
        <rect x="6" y="7" width="28" height="29" rx="2" fill={color} />
        <rect x="28" y="4" width="8" height="5" rx="1" fill={color} opacity={0.55} />
        <line x1="10" y1="13" x2="30" y2="13" stroke={color} strokeWidth="1.5" opacity={0.3} />
        <line x1="10" y1="17" x2="26" y2="17" stroke={color} strokeWidth="1.5" opacity={0.25} />
        <line x1="10" y1="21" x2="30" y2="21" stroke={color} strokeWidth="1.5" opacity={0.3} />
        <line x1="10" y1="25" x2="20" y2="25" stroke={color} strokeWidth="1.5" opacity={0.2} />
        <line x1="10" y1="29" x2="24" y2="29" stroke={color} strokeWidth="1.5" opacity={0.15} />
        <circle cx="10" cy="13" r="1" fill={color} opacity={0.4} />
      </g>
    ),
    html: (
      <g>
        <polygon points="20,2 37,11 33,37 20,40 7,37 3,11" fill={color} opacity={0.7} />
        <polygon points="20,5 34,12 31,35 20,37 9,35 6,12" fill={color} opacity={0.35} />
        <line x1="12" y1="16" x2="20" y2="10" stroke={color} strokeWidth="1.5" opacity={0.3} />
        <line x1="20" y1="10" x2="28" y2="16" stroke={color} strokeWidth="1.5" opacity={0.3} />
      </g>
    ),
    default: (
      <g>
        <rect x="7" y="5" width="26" height="32" rx="2" fill={color} />
        <rect x="7" y="5" width="26" height="6" rx="2" fill={color} opacity={0.5} />
        <rect x="13" y="16" width="14" height="12" rx="1" fill={color} opacity={0.3} />
        <rect x="13" y="32" width="14" height="1.5" rx="0.5" fill={color} opacity={0.2} />
      </g>
    ),
  };

  const shape = shapes[ext] ?? shapes.default;

  return (
    <div className="h-10 w-10 flex items-center justify-center shrink-0">
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} xmlns="http://www.w3.org/2000/svg">
        {shape}
      </svg>
    </div>
  );
}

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
    <Card className={cn('bg-background', onClick && 'cursor-pointer hover:text-primary transition-colors')} onClick={onClick}>
      <div className="flex items-center gap-4 h-[66px]">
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
            <FileIcon name={file.name} />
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

        {file.source !== 'seed' && (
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
        )}
      </div>
    </Card>
  );
}

export function FileCardSkeleton() {
  return (
    <Card className="flex items-center gap-4 h-[66px]">
      <Skeleton className="h-10 w-10 shrink-0" />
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
