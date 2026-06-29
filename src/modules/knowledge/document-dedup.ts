import { and, eq, inArray } from 'drizzle-orm';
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
  userSub: string;
  contentHash: string;
  sourceType: 'text' | 'image';
}): Promise<DuplicateUploadMatch | null> {
  const rows = await db.select().from(knowledgeDocuments)
    .where(and(
      eq(knowledgeDocuments.groupId, params.groupId),
      eq(knowledgeDocuments.contentHash, params.contentHash),
      eq(knowledgeDocuments.sourceType, params.sourceType),
      inArray(knowledgeDocuments.status, [...DEDUP_STATUSES]),
      eq(knowledgeDocuments.userId, params.userSub),
    ))
    .limit(1);

  const doc = rows[0] as DocumentRow | undefined;
  if (!doc) return null;

  return {
    document: doc,
    reason: doc.status === 'completed' ? 'completed' : 'in_progress',
  };
}
