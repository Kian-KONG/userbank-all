import type { Pool } from 'pg';
import type { PersonaSegment } from './persona-document-seed.service.js';

const SEED_NEWS_SEPARATOR = '::seed-news::';

export interface SeedPersonaNewsInput {
  id: string;
  name: string;
  traits: Record<string, unknown>;
}

export interface GeneratedSeedNews {
  id: string;
  personaId: string;
  title: string;
  url: string;
  snippet: string;
  source: 'seed';
  provider: 'seed';
  publishedAt: string;
  createdAt: string;
}

interface NewsTemplate {
  slug: string;
  title: string;
  snippet: string;
  publisher: 'bcg' | 'mckinsey' | 'deloitte';
  daysAgo: number;
}

function traitString(traits: Record<string, unknown>, key: string): string {
  const value = traits[key];
  return typeof value === 'string' ? value.trim() : '';
}

function resolveSegment(traits: Record<string, unknown>): PersonaSegment {
  return traits.segment === 'B2B' ? 'B2B' : 'B2C';
}

function buildSeedNewsId(personaId: string, slug: string): string {
  return `${personaId}${SEED_NEWS_SEPARATOR}${slug}`;
}

function offsetPublishedAt(base: Date, daysAgo: number): string {
  const date = new Date(base);
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString();
}

function buildSeedNewsUrl(personaId: string, slug: string, publisher: NewsTemplate['publisher']): string {
  const host = publisher === 'bcg'
    ? 'https://www.bcg.com/publications'
    : publisher === 'mckinsey'
      ? 'https://www.mckinsey.com/industries/technology-media-and-telecommunications/our-insights'
      : 'https://www2.deloitte.com/global/en/insights.html';
  const personaKey = encodeURIComponent(personaId.split('::').pop() ?? personaId);
  return `${host}?seed=${personaKey}&item=${slug}`;
}

function deriveB2CNewsTemplates(traits: Record<string, unknown>): NewsTemplate[] {
  const category = traitString(traits, 'category') || 'Residential Consumer';
  const hobby = traitString(traits, 'hobby');
  const consumption = traitString(traits, 'consumptionBehavior');
  const theme = hobby.split(',')[0]?.trim() || 'home comfort';
  const decisionStyle = consumption
    ? consumption.split('.')[0]?.trim().slice(0, 90)
    : `${category} purchase behavior`;

  return [
    {
      slug: 'lifestyle-trend-2025',
      title: `BCG Lifestyle Trend 2025: ${category} and European Home Living Outlook`,
      snippet: `Anonymized segment view on how ${category.toLowerCase()} households evaluate ${theme.toLowerCase()} without exposing individual identity. Highlights macro lifestyle shifts shaping premium home investments in 2025.`,
      publisher: 'bcg',
      daysAgo: 4,
    },
    {
      slug: 'commercial-report-2025',
      title: `Commercial Report: ${category} Decision Criteria in Residential Climate Markets`,
      snippet: `Market-level analysis for ${category.toLowerCase()} profiles: ${decisionStyle}. Useful for messaging and proof-point design while keeping end-user identity private.`,
      publisher: 'mckinsey',
      daysAgo: 11,
    },
  ];
}

function deriveB2BNewsTemplates(traits: Record<string, unknown>): NewsTemplate[] {
  const category = traitString(traits, 'category') || 'B2B Partner';
  const industry = traitString(traits, 'industrySector') || 'Building Services';
  const priorities = traitString(traits, 'strategicPriorities');
  const priorityHint = priorities
    ? priorities.split(';')[0]?.trim().slice(0, 100)
    : `${category.toLowerCase()} operating priorities`;

  return [
    {
      slug: 'b2b-commercial-report-2025',
      title: `Commercial Report 2025: ${category} Dynamics in ${industry}`,
      snippet: `Sector briefing for ${category.toLowerCase()} stakeholders. Covers ${priorityHint} with anonymized partner-role framing suitable for account planning.`,
      publisher: 'mckinsey',
      daysAgo: 5,
    },
    {
      slug: 'b2b-partner-trend-2025',
      title: `BCG B2B Trend 2025: Partner Ecosystem Expectations for ${category}`,
      snippet: `Role-based trend report for ${industry.toLowerCase()} channels. Focuses on enablement, service burden, and specification quality without referencing individual contacts.`,
      publisher: 'bcg',
      daysAgo: 12,
    },
  ];
}

export function buildSeedPersonaNews(
  persona: SeedPersonaNewsInput,
  baseNow: Date = new Date(),
): GeneratedSeedNews[] {
  const segment = resolveSegment(persona.traits);
  const templates = segment === 'B2B'
    ? deriveB2BNewsTemplates(persona.traits)
    : deriveB2CNewsTemplates(persona.traits);

  const createdAt = baseNow.toISOString();

  return templates.map((template) => {
    const title = template.title;
    const snippet = template.snippet;
    if (title.includes(persona.name) || snippet.includes(persona.name)) {
      throw new Error(`Seed news for ${persona.id} must not include persona name`);
    }

    return {
      id: buildSeedNewsId(persona.id, template.slug),
      personaId: persona.id,
      title,
      url: buildSeedNewsUrl(persona.id, template.slug, template.publisher),
      snippet,
      source: 'seed',
      provider: 'seed',
      publishedAt: offsetPublishedAt(baseNow, template.daysAgo),
      createdAt,
    };
  });
}

export async function seedPersonaNewsForOrg(pool: Pool, orgId: string): Promise<void> {
  const { rows } = await pool.query<{ id: string; name: string; traits: Record<string, unknown> | null }>(
    `SELECT id, name, traits
     FROM personas
     WHERE source = 'seed' AND group_id = $1`,
    [orgId],
  );

  if (rows.length === 0) {
    await pool.query(
      `DELETE FROM persona_news
       WHERE provider = 'seed'
         AND persona_id IN (
           SELECT id FROM personas WHERE group_id = $1
         )`,
      [orgId],
    );
    return;
  }

  const now = new Date();
  const keepIds: string[] = [];

  for (const persona of rows) {
    const items = buildSeedPersonaNews({
      id: persona.id,
      name: persona.name,
      traits: persona.traits ?? {},
    }, now);

    for (const item of items) {
      keepIds.push(item.id);

      const { rows: existingRows } = await pool.query<{ title: string; snippet: string; url: string }>(
        `SELECT title, snippet, url FROM persona_news WHERE id = $1`,
        [item.id],
      );
      const existing = existingRows[0];
      if (
        existing
        && existing.title === item.title
        && existing.snippet === item.snippet
        && existing.url === item.url
      ) {
        continue;
      }

      await pool.query(
        `INSERT INTO persona_news (
           id, persona_id, title, url, snippet, source, provider,
           published_at, fetched_at, raw, group_id, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, 'seed', 'seed', $6, $7, NULL, $8, $9, $9)
         ON CONFLICT (persona_id, url) DO UPDATE SET
           id = EXCLUDED.id,
           title = EXCLUDED.title,
           snippet = EXCLUDED.snippet,
           source = 'seed',
           provider = 'seed',
           published_at = EXCLUDED.published_at,
           fetched_at = EXCLUDED.fetched_at,
           group_id = EXCLUDED.group_id,
           updated_at = EXCLUDED.updated_at,
           created_at = persona_news.created_at`,
        [
          item.id,
          item.personaId,
          item.title,
          item.url,
          item.snippet,
          item.publishedAt,
          item.createdAt,
          orgId,
          item.createdAt,
        ],
      );
    }
  }

  await pool.query(
    `DELETE FROM persona_news
     WHERE provider = 'seed'
       AND persona_id = ANY($1::text[])
       AND NOT (id = ANY($2::text[]))`,
    [rows.map((row) => row.id), keepIds],
  );
}

export function isSeedPersonaNewsId(newsId: string): boolean {
  return newsId.includes(SEED_NEWS_SEPARATOR);
}
