import { db } from '../../plugins/db.js';
import { eq, desc, and, isNull } from 'drizzle-orm';
import { knowledgeDocuments, knowledgeChunks } from './db/schema.js';
import { deleteDocumentFiles } from './indexer/oss-storage.js';
import { ragDeleteDocument, ragDeleteTable } from '../rag/rag.client.js';
import { env } from '../../config/env.js';
import {
  isDocumentDeleted,
} from './document-access.js';

export {
  isDocumentDeleted,
  isDocumentVisibleToUser,
  isSeedKnowledgeDocument,
  isLegacyOrphanDocument,
  canUserDeleteDocument,
  canUserCancelDocument,
  canUserRetryDocument,
  isRetryableImageDocument,
  isDocumentIndexingActive,
  canViewKnowledgeAuditEvents,
  type KnowledgeManageOptions,
} from './document-access.js';

export interface DocumentRow {
  id: string;
  filename: string;
  sourceType: 'text' | 'image';
  status: 'pending' | 'processing' | 'completed' | 'partial' | 'failed' | 'cancelled';
  pageCount: number | null;
  expectedPageCount: number | null;
  size: number;
  groupId: string;
  userId: string | null;
  contentHash: string | null;
  errorMsg: string | null;
  deletedAt: string | null;
  deletedBy: string | null;
  createdAt: string;
}

export type DocumentListRow = DocumentRow;

export async function listDocuments(groupId: string): Promise<DocumentListRow[]> {
  const rows = await db.select().from(knowledgeDocuments)
    .where(and(
      eq(knowledgeDocuments.groupId, groupId),
      isNull(knowledgeDocuments.deletedAt),
    ))
    .orderBy(desc(knowledgeDocuments.createdAt));
  return rows as DocumentListRow[];
}

export async function getDocument(id: string): Promise<DocumentRow | null> {
  const rows = await db.select().from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.id, id)).limit(1);
  return (rows[0] ?? null) as DocumentRow | null;
}

export async function deleteDocument(id: string, actorUserId: string): Promise<boolean> {
  const doc = await getDocument(id);
  if (!doc) return false;
  if (isDocumentDeleted(doc)) return false;

  const now = new Date().toISOString();
  await db.update(knowledgeDocuments)
    .set({ deletedAt: now, deletedBy: actorUserId })
    .where(eq(knowledgeDocuments.id, id));

  // Best-effort local blob cleanup; metadata soft-delete already succeeded.
  await deleteDocumentFiles(doc.groupId, id).catch(() => {});
  if (env.RAG_SERVICE_URL.trim()) {
    await ragDeleteDocument(doc.groupId, id).catch(() => {});
    await ragDeleteTable(doc.groupId, id).catch(() => {});
  }

  return true;
}

export async function getDocumentPages(documentId: string): Promise<Array<{
  pageNumber: number;
  content: string;
  textOssKey: string;
  imageOssKey: string | null;
}>> {
  const rows = await db.select().from(knowledgeChunks)
    .where(eq(knowledgeChunks.documentId, documentId))
    .orderBy(knowledgeChunks.pageNumber);
  return rows.map(r => ({
    pageNumber: r.pageNumber,
    content: r.content,
    textOssKey: r.textOssKey,
    imageOssKey: r.imageOssKey,
  }));
}

export async function getImageDocumentIndexProgress(
  _doc: DocumentRow,
): Promise<{ expected: number; indexedDescPages: number; indexedChunkPages: number }> {
  return { expected: 0, indexedDescPages: 0, indexedChunkPages: 0 };
}
