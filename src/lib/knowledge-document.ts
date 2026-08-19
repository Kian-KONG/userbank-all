import type { KnowledgeDocument, KnowledgeDocumentStatus } from '@/types/knowledge';

export function isSeedKnowledgeDocument(docId: string): boolean {
  return docId.includes('::seed-knowledge::');
}

/** Keep the newest row per filename so superseded SSH/legacy imports stay hidden. */
export function preferLatestDocumentByFilename<
  T extends { id: string; filename: string; createdAt: string },
>(docs: T[]): T[] {
  const latest = new Map<string, T>();
  for (const doc of docs) {
    const prev = latest.get(doc.filename);
    if (!prev) {
      latest.set(doc.filename, doc);
      continue;
    }
    const prevTs = Date.parse(prev.createdAt) || 0;
    const nextTs = Date.parse(doc.createdAt) || 0;
    if (nextTs > prevTs || (nextTs === prevTs && doc.id > prev.id)) {
      latest.set(doc.filename, doc);
    }
  }
  const keep = new Set(Array.from(latest.values()).map((doc) => doc.id));
  return docs.filter((doc) => keep.has(doc.id));
}

/** @deprecated All uploads are org-owned. */
export function isLegacyOrphanDocument(doc: Pick<KnowledgeDocument, 'id' | 'userId'>): boolean {
  return doc.userId == null && !isSeedKnowledgeDocument(doc.id);
}

export interface KnowledgeManageOptions {
  canManageOrgKnowledge?: boolean;
}

export function canManageKnowledgeDocument(
  doc: Pick<KnowledgeDocument, 'id' | 'userId'>,
  _currentUserSub: string | null | undefined,
  options?: KnowledgeManageOptions,
): boolean {
  if (isSeedKnowledgeDocument(doc.id)) return false;
  return options?.canManageOrgKnowledge === true;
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
