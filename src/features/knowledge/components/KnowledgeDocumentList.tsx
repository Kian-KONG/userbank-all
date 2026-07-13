import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { canManageKnowledgeDocument, effectiveIndexedPages, isLegacyOrphanDocument, isRetryableImageDocument, resolveDocumentPageTotal, showImageIndexProgress, imageIndexErrorMessageClass } from '@/lib/knowledge-document';
import { useCanManageOrgKnowledge, useOrgFileUploadEnabled } from '@/features/auth/hooks/useOrgFeatures';
import type { KnowledgeDocument } from '@/types/knowledge';
import {
  AlertCircle,
  CheckCircle2,
  CircleStop,
  FileText,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';

function sourceTypeLabel(doc: KnowledgeDocument): string {
  if (doc.sourceType === 'image') {
    const lower = doc.filename.toLowerCase();
    if (lower.endsWith('.pdf')) return 'PDF';
    if (lower.endsWith('.ppt') || lower.endsWith('.pptx')) return 'PPT';
    return 'Image';
  }
  return 'Text';
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
interface KnowledgeDocumentListProps {
  title: string;
  documents: KnowledgeDocument[];
  isLoading: boolean;
  emptyTitle: string;
  currentUserSub: string | null | undefined;
  onCancel: (id: string) => void;
  onDelete: (id: string) => void;
  onRetry?: (id: string) => void;
  cancellingId?: string;
  deletingId?: string;
  retryingId?: string;
}

export function KnowledgeDocumentList({
  title,
  documents,
  isLoading,
  emptyTitle,
  currentUserSub,
  onCancel,
  onDelete,
  onRetry,
  cancellingId,
  deletingId,
  retryingId,
}: KnowledgeDocumentListProps) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-muted-foreground mb-3 ml-1">
        {title} ({documents.length})
      </h2>

      {isLoading && documents.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="flex items-center gap-4 h-[66px]">
              <Skeleton className="h-10 w-10 shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-8 w-8 rounded" />
            </Card>
          ))}
        </div>
      ) : documents.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-muted-foreground text-lg font-medium mb-2">{emptyTitle}</p>
        </div>
      ) : (
        <div className="divide-y divide-[#c3c3c4]">
          {documents.map((doc) => (
            <DocumentRow
              key={doc.id}
              document={doc}
              currentUserSub={currentUserSub}
              onCancel={onCancel}
              onDelete={onDelete}
              onRetry={onRetry}
              isCancelling={cancellingId === doc.id}
              isDeleting={deletingId === doc.id}
              isRetrying={retryingId === doc.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface DocumentRowProps {
  document: KnowledgeDocument;
  currentUserSub: string | null | undefined;
  onCancel: (id: string) => void;
  onDelete: (id: string) => void;
  onRetry?: (id: string) => void;
  isCancelling: boolean;
  isDeleting: boolean;
  isRetrying: boolean;
}

function DocumentRow({
  document: doc,
  currentUserSub,
  onCancel,
  onDelete,
  onRetry,
  isCancelling,
  isDeleting,
  isRetrying,
}: DocumentRowProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canManageOrgKnowledge = useCanManageOrgKnowledge();
  const orgFileUploadEnabled = useOrgFileUploadEnabled();
  const canManage = canManageKnowledgeDocument(doc, currentUserSub, {
    canManageOrgKnowledge,
    orgFileUploadEnabled,
  });
  const isIndexing = doc.status === 'pending' || doc.status === 'processing';
  const isOrphan = isLegacyOrphanDocument(doc);
  const canCancel = canManage && isIndexing;
  const canRetry = canManage && isRetryableImageDocument(doc);
  const canDelete = canManage && (!isIndexing || isOrphan || canManageOrgKnowledge);

  const statusIcons: Record<KnowledgeDocument['status'], React.ReactNode> = {
    pending: <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />,
    processing: <Loader2 className="h-4 w-4 animate-spin text-foreground/60" />,
    partial: <AlertCircle className="h-4 w-4 text-amber-600" />,
    completed: <CheckCircle2 className="h-4 w-4 text-foreground" />,
    failed: <AlertCircle className="h-4 w-4 text-destructive" />,
    cancelled: <CircleStop className="h-4 w-4 text-muted-foreground" />,
  };

  const statusLabels: Record<KnowledgeDocument['status'], string> = {
    pending: 'Pending',
    processing: 'Processing',
    partial: t('knowledge.statusPartial', 'Partial'),
    completed: 'Ready',
    failed: 'Error',
    cancelled: 'Cancelled',
  };

  const statusVariants: Record<KnowledgeDocument['status'], 'secondary' | 'default' | 'destructive'> = {
    pending: 'secondary',
    processing: 'secondary',
    partial: 'secondary',
    completed: 'default',
    failed: 'destructive',
    cancelled: 'secondary',
  };

  return (
    <Card className="bg-background">
      <div className="flex items-center gap-4 min-h-[66px] px-4 py-2">
        <button
          type="button"
          className="flex flex-1 items-center gap-4 min-w-0 text-left"
          onClick={() => navigate(`/knowledge/documents/${doc.id}`)}
        >
          <div className="shrink-0 flex items-center justify-center h-10 w-10">
            {doc.sourceType === 'image' ? (
              <ImageIcon className="h-8 w-8 text-muted-foreground" />
            ) : (
              <FileText className="h-8 w-8 text-muted-foreground" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{doc.filename}</p>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <Badge variant="outline" className="text-[10px] h-5">
                {sourceTypeLabel(doc)}
              </Badge>
              {resolveDocumentPageTotal(doc) != null && (
                <span className="text-xs text-muted-foreground">
                  {resolveDocumentPageTotal(doc)} page{resolveDocumentPageTotal(doc) !== 1 ? 's' : ''}
                </span>
              )}
              {showImageIndexProgress(doc) && (
                <Badge variant="outline" className="text-[10px] h-5">
                  {t('knowledge.indexProgress', {
                    indexed: effectiveIndexedPages(doc),
                    total: resolveDocumentPageTotal(doc),
                    defaultValue: '{{indexed}}/{{total}} pages indexed',
                  })}
                </Badge>
              )}
              <span className="text-xs text-muted-foreground">{formatSize(doc.size)}</span>
              <Badge variant={statusVariants[doc.status]} className="text-[10px] h-5 gap-1">
                {statusIcons[doc.status]}
                {statusLabels[doc.status]}
              </Badge>
            </div>
            {doc.errorMsg && isRetryableImageDocument(doc) && (
              <p className={`text-xs mt-1 line-clamp-1 ${imageIndexErrorMessageClass(doc.status)}`}>
                {doc.errorMsg}
              </p>
            )}
            {doc.status === 'cancelled' && (
              <p className="text-xs text-muted-foreground mt-1">
                {t('knowledge.cancelledHint', 'Indexing was cancelled. You can delete this document when ready.')}
              </p>
            )}
            {isOrphan && isIndexing && (
              <p className="text-xs text-muted-foreground mt-1">
                {t(
                  'knowledge.legacyOrphanHint',
                  'Legacy group upload with no owner. Any org member can cancel or delete it.',
                )}
              </p>
            )}
          </div>
        </button>

        {canRetry && onRetry ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            disabled={isRetrying}
            onClick={() => onRetry(doc.id)}
          >
            {isRetrying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <RefreshCw className="h-4 w-4 mr-1" />
                {t('knowledge.retryIndexing', 'Continue')}
              </>
            )}
          </Button>
        ) : null}

        {canCancel ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0"
            disabled={isCancelling}
            onClick={() => onCancel(doc.id)}
          >
            {isCancelling ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <CircleStop className="h-4 w-4 mr-1" />
                Cancel
              </>
            )}
          </Button>
        ) : null}

        {canDelete ? (
          confirmDelete ? (
            <div className="flex items-center gap-1 shrink-0 max-w-[280px]">
              <span className="text-xs text-destructive font-medium line-clamp-3">
                {isOrphan && isIndexing
                  ? `Delete legacy document "${doc.filename}"? This will stop indexing and cannot be undone.`
                  : `Delete "${doc.filename}"? This cannot be undone.`}
              </span>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isDeleting}
                onClick={() => {
                  onDelete(doc.id);
                  setConfirmDelete(false);
                }}
              >
                Delete
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setConfirmDelete(false)}
                aria-label="Cancel delete"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0"
              disabled={isDeleting}
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${doc.filename}`}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          )
        ) : null}
      </div>
    </Card>
  );
}
