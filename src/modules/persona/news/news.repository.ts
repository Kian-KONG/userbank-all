import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, personas, pool } from '../../../plugins/db.js';
import type { Persona } from '../persona.service.js';
import type { PersonaNewsItem, SearchResult } from './news.types.js';

const FETCH_STALE_MS = 30 * 60 * 1000;

export async function startFetch(persona: Persona, fetchDate: string): Promise<boolean> {
  const now = new Date().toISOString();
  const staleBefore = new Date(Date.now() - FETCH_STALE_MS).toISOString();

  const result = await pool.query(
    `INSERT INTO persona_news_fetches (persona_id, fetch_date, group_id, status, created_at, updated_at)
     VALUES ($1, $2, $3, 'processing', $4, $4)
     ON CONFLICT (persona_id, fetch_date) DO UPDATE
       SET status = 'processing',
           group_id = $3,
           updated_at = $4
       WHERE persona_news_fetches.status IN ('failed', 'skipped', 'no_provider')
          OR (persona_news_fetches.status = 'processing' AND persona_news_fetches.updated_at < $5)
     RETURNING status`,
    [persona.id, fetchDate, persona.groupId, now, staleBefore],
  );

  return (result.rowCount ?? 0) > 0;
}

export async function markFetched(persona: Persona, fetchDate: string, status: string): Promise<void> {
  const now = new Date().toISOString();
  await pool.query(
    `INSERT INTO persona_news_fetches (persona_id, fetch_date, group_id, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $5)
     ON CONFLICT (persona_id, fetch_date) DO UPDATE
       SET status = $4,
           updated_at = $5`,
    [persona.id, fetchDate, persona.groupId, status, now],
  );

  if (status !== 'failed') {
    await db
      .update(personas)
      .set({ lastNewsFetchAt: fetchDate } as never)
      .where(eq(personas.id, persona.id));
  }
}

export async function findPersonaNews(personaId: string): Promise<PersonaNewsItem[]> {
  const result = await pool.query<{
    id: string;
    persona_id: string;
    title: string;
    url: string;
    snippet: string | null;
    source: string;
    provider: string;
    published_at: string | null;
    created_at: string;
  }>(
    `SELECT id, persona_id, title, url, snippet, source, provider, published_at, created_at
     FROM persona_news
     WHERE persona_id = $1
     ORDER BY published_at DESC NULLS LAST, created_at DESC`,
    [personaId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    personaId: row.persona_id,
    title: row.title,
    url: row.url,
    snippet: row.snippet ?? '',
    source: row.provider || row.source,
    provider: row.provider || row.source,
    publishedAt: row.published_at ?? null,
    createdAt: row.created_at,
  }));
}

export async function storeNews(persona: Persona, results: SearchResult[]): Promise<void> {
  const now = new Date().toISOString();

  for (const result of results) {
    const id = createHash('sha256').update(`${persona.id}:${result.url}`).digest('hex');
    await pool.query(
      `INSERT INTO persona_news
        (id, persona_id, title, url, snippet, source, provider, published_at, fetched_at, raw, group_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $8, $8)
       ON CONFLICT (persona_id, url) DO UPDATE SET
         title = EXCLUDED.title,
         snippet = EXCLUDED.snippet,
         source = EXCLUDED.source,
         provider = EXCLUDED.provider,
         published_at = EXCLUDED.published_at,
         fetched_at = EXCLUDED.fetched_at,
         raw = EXCLUDED.raw,
         group_id = EXCLUDED.group_id,
         updated_at = EXCLUDED.updated_at`,
      [
        id,
        persona.id,
        result.title,
        result.url,
        result.snippet,
        result.provider,
        result.publishedAt,
        now,
        JSON.stringify(result.raw),
        persona.groupId,
      ],
    );
  }
}
