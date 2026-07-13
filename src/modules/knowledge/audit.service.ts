import { randomUUID } from 'node:crypto';
import { and, desc, eq, lt } from 'drizzle-orm';
import { db } from '../../plugins/db.js';
import {
  knowledgeAuditEvents,
  type KnowledgeAuditAction,
} from './db/schema.js';

export type { KnowledgeAuditAction };

export interface KnowledgeAuditEventRow {
  id: string;
  groupId: string;
  actorUserId: string;
  documentId: string | null;
  action: KnowledgeAuditAction;
  filename: string | null;
  sourceType: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface RecordKnowledgeAuditEventInput {
  groupId: string;
  actorUserId: string;
  documentId?: string | null;
  action: KnowledgeAuditAction;
  filename?: string | null;
  sourceType?: string | null;
  metadata?: Record<string, unknown>;
}

/** Best-effort audit write; never throws to the caller. */
export async function recordKnowledgeAuditEvent(
  input: RecordKnowledgeAuditEventInput,
): Promise<void> {
  try {
    const now = new Date().toISOString();
    await db.insert(knowledgeAuditEvents).values({
      id: randomUUID(),
      groupId: input.groupId,
      actorUserId: input.actorUserId,
      documentId: input.documentId ?? null,
      action: input.action,
      filename: input.filename ?? null,
      sourceType: input.sourceType ?? null,
      metadata: input.metadata ?? {},
      createdAt: now,
    });
  } catch (err) {
    console.warn('[knowledge-audit] failed to record event', {
      action: input.action,
      groupId: input.groupId,
      documentId: input.documentId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function listKnowledgeAuditEvents(params: {
  groupId: string;
  limit?: number;
  cursor?: string | null;
}): Promise<KnowledgeAuditEventRow[]> {
  const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
  const conditions = [eq(knowledgeAuditEvents.groupId, params.groupId)];
  if (params.cursor) {
    conditions.push(lt(knowledgeAuditEvents.createdAt, params.cursor));
  }

  const rows = await db.select()
    .from(knowledgeAuditEvents)
    .where(and(...conditions))
    .orderBy(desc(knowledgeAuditEvents.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    groupId: row.groupId,
    actorUserId: row.actorUserId,
    documentId: row.documentId,
    action: row.action as KnowledgeAuditAction,
    filename: row.filename,
    sourceType: row.sourceType,
    metadata: (row.metadata ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt,
  }));
}
