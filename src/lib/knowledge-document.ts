import type { KnowledgeDocument, KnowledgeDocumentStatus } from '@/types/knowledge';

export function isSeedKnowledgeDocument(docId: string): boolean {
  return docId.includes('::seed-knowledge::');
}

/** Pre–user-isolation uploads: org-visible rows with no uploader id. */
export function isLegacyOrphanDocument(doc: Pick<KnowledgeDocument, 'id' | 'userId'>): boolean {
  return doc.userId == null && !isSeedKnowledgeDocument(doc.id);
}

export interface KnowledgeManageOptions {
  canManageOrgKnowledge?: boolean;
  orgFileUploadEnabled?: boolean;
}

export function canManageKnowledgeDocument(
  doc: Pick<KnowledgeDocument, 'id' | 'userId'>,
  currentUserSub: string | null | undefined,
  options?: KnowledgeManageOptions,
): boolean {
  if (isSeedKnowledgeDocument(doc.id)) return false;
  if (options?.canManageOrgKnowledge) return true;
  if (currentUserSub && doc.userId === currentUserSub) return true;
  if (isLegacyOrphanDocument(doc) && (options?.orgFileUploadEnabled ?? true)) return true;
  return false;
}

export function isRetryableImageDocument(
  doc: Pick<KnowledgeDocument, 'sourceType' | 'status'>,
): boolean {
  return doc.sourceType === 'image' && (doc.status === 'failed' || doc.status === 'partial');
}

export function resolveDocumentPageTotal(
  doc: Pick<KnowledgeDocument, 'expectedPageCount' | 'pageCount'>,
): number | undefined {
  const total = doc.expectedPageCount ?? doc.pageCount;
  return total != null && total > 0 ? total : undefined;
}

/** Vision and embed phases report different counters; show whichever is further along. */
export function effectiveIndexedPages(
  doc: Pick<KnowledgeDocument, 'indexedDescPages' | 'indexedChunkPages'>,
): number {
  return Math.max(doc.indexedDescPages ?? 0, doc.indexedChunkPages ?? 0);
}

export function showImageIndexProgress(
  doc: Pick<KnowledgeDocument, 'sourceType' | 'status' | 'pageCount' | 'expectedPageCount'>,
): boolean {
  const total = resolveDocumentPageTotal(doc);
  return (
    doc.sourceType === 'image'
    && (doc.status === 'processing' || doc.status === 'partial' || doc.status === 'failed')
    && total != null
  );
}

export function isImageIndexErrorStatus(status: KnowledgeDocumentStatus): boolean {
  return status === 'failed' || status === 'partial';
}

export function imageIndexErrorMessageClass(status: KnowledgeDocumentStatus): string {
  return status === 'partial' ? 'text-amber-600' : 'text-destructive';
}
