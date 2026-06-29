import type { KnowledgeDocument } from '@/types/knowledge';

const ACTIVE_DEDUP_STATUSES = new Set([
  'completed',
  'pending',
  'processing',
  'partial',
]);

export function findDuplicateDocumentInList(
  contentHash: string,
  documents: KnowledgeDocument[],
): KnowledgeDocument | undefined {
  return documents.find(
    (doc) => doc.contentHash === contentHash && ACTIVE_DEDUP_STATUSES.has(doc.status),
  );
}

export function duplicateSkipMessage(
  reason: 'completed' | 'in_progress',
): string {
  return reason === 'completed'
    ? 'Identical file already indexed; skipped.'
    : 'Identical file is already being processed; skipped.';
}
