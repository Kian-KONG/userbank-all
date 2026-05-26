import { db, replyStyles } from '../../plugins/db.js';
import { eq } from 'drizzle-orm';

export interface ReplyStyleRow {
  id: string;
  name: string;
  prompt: string;
  isDefault: number;
  createdAt: string;
  updatedAt: string;
}

export async function getReplyStyle(id: string): Promise<ReplyStyleRow | null> {
  const [row] = await db.select().from(replyStyles).where(eq(replyStyles.id, id)).limit(1);
  return (row ?? null) as ReplyStyleRow | null;
}

export async function listReplyStyles(): Promise<ReplyStyleRow[]> {
  return await db.select().from(replyStyles) as ReplyStyleRow[];
}
