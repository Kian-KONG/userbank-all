import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorMessage } from '@/components/ErrorMessage';
import { useKnowledgeAuditEvents } from '@/features/knowledge/hooks/useKnowledgeAuditEvents';
import { getErrorMessage } from '@/lib/errors';
import type { KnowledgeAuditAction, KnowledgeAuditEvent } from '@/types/knowledge';

function actionLabelKey(action: KnowledgeAuditAction): string {
  switch (action) {
    case 'upload':
      return 'knowledge.activity.actions.upload';
    case 'upload_skipped':
      return 'knowledge.activity.actions.uploadSkipped';
    case 'delete':
      return 'knowledge.activity.actions.delete';
    case 'cancel':
      return 'knowledge.activity.actions.cancel';
    case 'retry':
      return 'knowledge.activity.actions.retry';
    case 'page_update':
      return 'knowledge.activity.actions.pageUpdate';
    default:
      return 'knowledge.activity.actions.unknown';
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function truncateUserId(userId: string): string {
  if (userId.length <= 12) return userId;
  return `${userId.slice(0, 6)}…${userId.slice(-4)}`;
}

function AuditRow({ event }: { event: KnowledgeAuditEvent }) {
  const { t } = useTranslation();
  const isDeleted = event.action === 'delete';
  const canLink = Boolean(event.documentId) && !isDeleted;

  return (
    <div className="flex min-h-[66px] items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{t(actionLabelKey(event.action))}</Badge>
          {isDeleted && (
            <Badge variant="outline">{t('knowledge.activity.deletedBadge')}</Badge>
          )}
          <span className="text-xs text-muted-foreground">{formatTime(event.createdAt)}</span>
        </div>
        <p className="mt-1 truncate text-sm font-medium text-foreground">
          {canLink ? (
            <Link
              to={`/knowledge/documents/${event.documentId}`}
              className="hover:underline"
            >
              {event.filename || event.documentId}
            </Link>
          ) : (
            event.filename || event.documentId || t('knowledge.activity.unknownFile')
          )}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t('knowledge.activity.actor', { id: truncateUserId(event.actorUserId) })}
        </p>
      </div>
    </div>
  );
}

export function KnowledgeActivityPage() {
  const { t } = useTranslation();
  const query = useKnowledgeAuditEvents();
  const events = query.data?.events ?? [];

  if (query.isPending) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-[66px] w-full rounded-md" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorMessage
        message={getErrorMessage(query.error, t('knowledge.activity.loadError'))}
      />
    );
  }

  if (events.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-muted-foreground">{t('knowledge.activity.empty')}</p>
      </div>
    );
  }

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">
          {t('knowledge.activity.listTitle')}
        </h2>
        <span className="text-xs text-muted-foreground">
          {t('knowledge.activity.count', { count: events.length })}
        </span>
      </div>
      <Card className="overflow-hidden divide-y divide-[#c3c3c4]">
        {events.map((event) => (
          <AuditRow key={event.id} event={event} />
        ))}
      </Card>
    </section>
  );
}
