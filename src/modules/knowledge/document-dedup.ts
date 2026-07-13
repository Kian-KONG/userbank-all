import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../../plugins/db.js';
import { knowledgeDocuments } from './db/schema.js';
import type { DocumentRow } from './document.service.js';

const DEDUP_STATUSES = ['pending', 'processing', 'partial', 'completed'] as const;

export interface DuplicateUploadMatch {
  document: DocumentRow;
  reason: 'completed' | 'in_progress';
}

export async function findDuplicateUpload(params: {
  groupId: string;
  /** Document owner scope: user sub, or null for org-owned uploads. */
  userId: string | null;
  contentHash: string;
  sourceType: 'text' | 'image';
}): Promise<DuplicateUploadMatch | null> {
  const ownerFilter = params.userId == null
    ? isNull(knowledgeDocuments.userId)
    : eq(knowledgeDocuments.userId, params.userId);

  const rows = await db.select().from(knowledgeDocuments)
    .where(and(
      eq(knowledgeDocuments.groupId, params.groupId),
      eq(knowledgeDocuments.contentHash, params.contentHash),
      eq(knowledgeDocuments.sourceType, params.sourceType),
      inArray(knowledgeDocuments.status, [...DEDUP_STATUSES]),
      isNull(knowledgeDocuments.deletedAt),
      ownerFilter,
    ))
    .limit(1);

  const doc = rows[0] as DocumentRow | undefined;
  if (!doc) return null;

  return {
    document: doc,
    reason: doc.status === 'completed' ? 'completed' : 'in_progress',
  };
}
