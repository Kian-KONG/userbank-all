export function isDocumentDeleted(doc: { deletedAt?: string | null }): boolean {
  return doc.deletedAt != null;
}

export function isDocumentVisibleToUser(
  _doc: { userId?: string | null },
  _userSub: string,
): boolean {
  // Org members can read all knowledge documents in their tenant.
  return true;
}

export function isSeedKnowledgeDocument(docId: string): boolean {
  return docId.includes('::seed-knowledge::');
}

/** @deprecated All uploads are org-owned; kept for UI compatibility. */
export function isLegacyOrphanDocument(
  doc: { id: string; userId: string | null },
): boolean {
  return doc.userId == null && !isSeedKnowledgeDocument(doc.id);
}

export interface KnowledgeManageOptions {
  /** User is on the knowledge writer allowlist (org or global env). */
  canManageOrgKnowledge?: boolean;
}

export function isDocumentIndexingActive(status: string): boolean {
  return status === 'pending' || status === 'processing';
}

function canManageNonSeedDocument(
  doc: { id: string; userId: string | null },
  _userSub: string,
  options?: KnowledgeManageOptions,
): boolean {
  if (isSeedKnowledgeDocument(doc.id)) return false;
  return options?.canManageOrgKnowledge === true;
}

export function canUserDeleteDocument(
  doc: { id: string; userId: string | null },
  userSub: string,
  options?: KnowledgeManageOptions,
): boolean {
  return canManageNonSeedDocument(doc, userSub, options);
}

export function canUserCancelDocument(
  doc: { id: string; userId: string | null; status: string },
  userSub: string,
  options?: KnowledgeManageOptions,
): boolean {
  if (!isDocumentIndexingActive(doc.status)) return false;
  return canManageNonSeedDocument(doc, userSub, options);
}

export function isRetryableImageDocument(
  doc: { sourceType: string; status: string },
): boolean {
  return doc.sourceType === 'image' && (doc.status === 'failed' || doc.status === 'partial');
}

export function canUserRetryDocument(
  doc: { id: string; userId: string | null; status: string; sourceType: string },
  userSub: string,
  options?: KnowledgeManageOptions,
): boolean {
  if (!isRetryableImageDocument(doc)) return false;
  return canManageNonSeedDocument(doc, userSub, options);
}

/** Writers-only gate used by GET /documents/audit-events. */
export function canViewKnowledgeAuditEvents(
  options?: KnowledgeManageOptions,
): boolean {
  return options?.canManageOrgKnowledge === true;
}
