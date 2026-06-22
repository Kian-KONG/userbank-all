import type { KnowledgeDocument } from '@/types/knowledge';

export function isSeedKnowledgeDocument(docId: string): boolean {
  return docId.includes('::seed-knowledge::');
}

/** Pre–user-isolation uploads: org-visible rows with no uploader id. */
export function isLegacyOrphanDocument(doc: Pick<KnowledgeDocument, 'id' | 'userId'>): boolean {
  return doc.userId == null && !isSeedKnowledgeDocument(doc.id);
}

export function canManageKnowledgeDocument(
  doc: Pick<KnowledgeDocument, 'id' | 'userId'>,
  currentUserSub: string | null | undefined,
): boolean {
  if (isLegacyOrphanDocument(doc)) return true;
  return Boolean(currentUserSub && doc.userId === currentUserSub);
}
