import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { env } from '../../config/env.js';
import {
  buildSeedConversationId,
  buildSeedGroupConversationId,
  deriveSeedConversationTitle,
  parseSeedGroupChatsFile,
  parseSeedPersonaChatsFile,
  resolveSeedConversationsForPersona,
  resolveSeedConversationTime,
  resolveSeedGroupConversationBaseTime,
  resolveSeedMessageTime,
  resolveSeedPersonaConversationBaseTime,
  type PersonaSeedConversation,
  type SeedChatMessage,
  type SeedGroupChat,
  type SeedGroupChatsFile,
  type SeedPersonaChatsFile,
} from '../../modules/persona/persona-seed-chat.service.js';
import type { Persona } from '../../modules/persona/persona.service.js';
import {
  loadSeedManifest,
  resolveSeedFileCandidates,
  resolveSeedKnowledgeDir,
  resolveSeedPersonaDocsDir,
  resolveSeedPackForOrg,
  type SeedResource,
} from './seed-manifest.js';

const SEED_ID_SEPARATOR = '::';

export function scopedSeedId(orgId: string, baseId: string): string {
  return `${orgId}${SEED_ID_SEPARATOR}${baseId}`;
}

export function parseConfiguredSeedOrgIds(): string[] {
  return env.LOGTO_SEED_ORG_IDS
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

export async function ensureOrgSeeded(pool: Pool, orgId: string): Promise<void> {
  const orgIdTrimmed = orgId.trim();
  if (!orgIdTrimmed) {
    return;
  }

  const manifest = await loadSeedManifest();
  const pack = resolveSeedPackForOrg(orgIdTrimmed, manifest);
  console.info(`[org-seed] Seeding org=${orgIdTrimmed} pack=${pack}`);

  await cleanupLegacyGlobalSeedRows(pool);
  await cleanupStaleOrgSeedRows(pool, orgIdTrimmed);
  await cleanupOrphanSeedConversations(pool, orgIdTrimmed);
  await seedPersonasForOrg(pool, orgIdTrimmed);
  await seedGroupChatsForOrg(pool, orgIdTrimmed);
  await seedProductsForOrg(pool, orgIdTrimmed);
  await seedOrgKnowledge(pool, orgIdTrimmed);
  await seedOrgPersonaDocs(pool, orgIdTrimmed);
}

export async function seedConfiguredOrganizations(pool: Pool): Promise<void> {
  for (const orgId of parseConfiguredSeedOrgIds()) {
    await ensureOrgSeeded(pool, orgId);
  }
}

async function cleanupOrphanSeedConversations(pool: Pool, orgId: string): Promise<void> {
  await pool.query(
    `DELETE FROM messages
     WHERE conversation_id IN (
       SELECT c.id FROM conversations c
       WHERE c.group_id = $1
         AND c.persona_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM personas p WHERE p.id = c.persona_id)
     )`,
    [orgId],
  );
  await pool.query(
    `DELETE FROM conversation_personas cp
     USING conversations c
     WHERE cp.conversation_id = c.id
       AND c.group_id = $1
       AND NOT EXISTS (SELECT 1 FROM personas p WHERE p.id = cp.persona_id)`,
    [orgId],
  );
  await pool.query(
    `DELETE FROM conversations c
     WHERE c.group_id = $1
       AND c.persona_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM personas p WHERE p.id = c.persona_id)`,
    [orgId],
  );
}

async function cleanupLegacyGlobalSeedRows(pool: Pool): Promise<void> {
  await pool.query(`DELETE FROM product_projects WHERE source = 'seed' AND group_id IS NULL`);
  await pool.query(`DELETE FROM personas WHERE source = 'seed' AND group_id IS NULL`);
}

/** Remove seed rows that no longer exist in the org's current pack (e.g. after pack remapping). */
async function cleanupStaleOrgSeedRows(pool: Pool, orgId: string): Promise<void> {
  const personaBaseIds = await readSeedBaseIds(orgId, 'personas');
  const productBaseIds = await readSeedBaseIds(orgId, 'products');

  await deleteStaleSeedRows(pool, 'product_projects', orgId, productBaseIds);
  await deleteStaleSeedRows(pool, 'personas', orgId, personaBaseIds);
}

async function deleteStaleSeedRows(
  pool: Pool,
  table: 'personas' | 'product_projects',
  orgId: string,
  baseIds: string[],
): Promise<void> {
  if (baseIds.length === 0) {
    await pool.query(
      `DELETE FROM ${table} WHERE source = 'seed' AND group_id = $1`,
      [orgId],
    );
    return;
  }

  const keepIds = baseIds.map((baseId) => scopedSeedId(orgId, baseId));
  await pool.query(
    `DELETE FROM ${table} WHERE source = 'seed' AND group_id = $1 AND NOT (id = ANY($2::text[]))`,
    [orgId, keepIds],
  );
}

export function parseSeedBaseIds(raw: string, resource: SeedResource): string[] {
  try {
    const data = JSON.parse(raw) as {
      personas?: Array<{ id?: string }>;
      projects?: Array<{ id?: string }>;
    };

    if (resource === 'personas') {
      return (data.personas ?? [])
        .map((entry) => entry.id?.trim())
        .filter((id): id is string => Boolean(id));
    }

    return (data.projects ?? [])
      .map((entry) => entry.id?.trim())
      .filter((id): id is string => Boolean(id));
  } catch {
    return [];
  }
}

async function readSeedBaseIds(orgId: string, resource: SeedResource): Promise<string[]> {
  const raw = await readSeedResource(orgId, resource);
  if (!raw) {
    return [];
  }
  return parseSeedBaseIds(raw, resource);
}

export async function loadSeedPersonaChats(orgId: string): Promise<SeedPersonaChatsFile | null> {
  const raw = await readSeedResource(orgId, 'persona-chats');
  if (!raw) return null;
  return parseSeedPersonaChatsFile(raw);
}

export async function loadSeedGroupChats(orgId: string): Promise<SeedGroupChatsFile | null> {
  const raw = await readSeedResource(orgId, 'group-chats');
  if (!raw) return null;
  return parseSeedGroupChatsFile(raw);
}

async function seedPersonasForOrg(pool: Pool, orgId: string): Promise<void> {
  const raw = await readSeedResource(orgId, 'personas');
  if (!raw) return;

  const seedChats = await loadSeedPersonaChats(orgId);

  try {
    const data = JSON.parse(raw) as {
      personas: Array<{
        id: string;
        name: string;
        description: string;
        emoji: string;
        avatar?: string;
        systemPrompt: string;
        traits: Record<string, unknown>;
        context?: Record<string, unknown>;
        newsEnabled?: boolean;
      }>;
    };
    const now = new Date().toISOString();

    for (const persona of data.personas) {
      const scopedPersonaId = scopedSeedId(orgId, persona.id);
      const avatar = persona.avatar ?? `emoji:${persona.emoji}`;
      await pool.query(
        `INSERT INTO personas (id, name, description, system_prompt, avatar, traits, context, news_enabled, model, temperature, source, group_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'seed', $11, $12, $13)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           system_prompt = EXCLUDED.system_prompt,
           avatar = EXCLUDED.avatar,
           traits = EXCLUDED.traits,
           context = EXCLUDED.context,
           news_enabled = EXCLUDED.news_enabled,
           model = EXCLUDED.model,
           temperature = EXCLUDED.temperature,
           group_id = EXCLUDED.group_id,
           updated_at = EXCLUDED.updated_at`,
        [
          scopedPersonaId,
          persona.name,
          persona.description,
          persona.systemPrompt,
          avatar,
          JSON.stringify(persona.traits),
          JSON.stringify(persona.context ?? {}),
          persona.newsEnabled ?? false,
          'gemini-3.5-flash',
          0.7,
          orgId,
          now,
          now,
        ],
      );

      const seedPersona: Persona = {
        id: scopedPersonaId,
        name: persona.name,
        systemPrompt: persona.systemPrompt,
        description: persona.description,
        model: 'gemini-3.5-flash',
        temperature: 0.7,
        avatar,
        traits: persona.traits,
        context: persona.context ?? {},
        newsEnabled: persona.newsEnabled ?? false,
        source: 'seed',
        groupId: orgId,
        createdAt: now,
        updatedAt: now,
      };

      const seedConversations = resolveSeedConversationsForPersona(seedPersona, seedChats);
      if (seedConversations?.length) {
        await upsertSeedConversations(pool, {
          orgId,
          personaId: scopedPersonaId,
          conversations: seedConversations,
        });
      }
    }
  } catch {
    // Invalid seed file - personas are managed via API.
  }
}

async function conversationPersonasHasCreatedAt(pool: Pool): Promise<boolean> {
  const { rows } = await pool.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'conversation_personas'
         AND column_name = 'created_at'
     ) AS exists`,
  );
  return Boolean(rows[0]?.exists);
}

async function upsertSeedConversations(
  pool: Pool,
  input: {
    orgId: string;
    personaId: string;
    conversations: PersonaSeedConversation[];
  },
): Promise<void> {
  const keepIds = input.conversations.map((conversation) =>
    buildSeedConversationId(input.personaId, conversation.id),
  );

  await cleanupStaleSeedConversationsForPersona(pool, input.orgId, input.personaId, keepIds);

  const hasCreatedAt = await conversationPersonasHasCreatedAt(pool);
  const personaBaseTime = resolveSeedPersonaConversationBaseTime(input.personaId);
  for (let index = 0; index < input.conversations.length; index++) {
    const conversation = input.conversations[index];
    const conversationId = buildSeedConversationId(input.personaId, conversation.id);
    const title = deriveSeedConversationTitle(conversation.messages);
    const conversationTime = resolveSeedConversationTime(personaBaseTime, index).toISOString();

    await pool.query(
      `INSERT INTO conversations (id, title, persona_id, group_id, mode, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'single', $5, $6)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         persona_id = EXCLUDED.persona_id,
         group_id = EXCLUDED.group_id,
         mode = EXCLUDED.mode,
         created_at = EXCLUDED.created_at,
         updated_at = EXCLUDED.updated_at`,
      [
        conversationId,
        title,
        input.personaId,
        input.orgId,
        conversationTime,
        conversationTime,
      ],
    );

    await pool.query(
      `DELETE FROM conversation_personas WHERE conversation_id = $1`,
      [conversationId],
    );
    if (hasCreatedAt) {
      await pool.query(
        `INSERT INTO conversation_personas (conversation_id, persona_id, position, created_at)
         VALUES ($1, $2, 0, $3)
         ON CONFLICT (conversation_id, persona_id) DO NOTHING`,
        [conversationId, input.personaId, conversationTime],
      );
    } else {
      await pool.query(
        `INSERT INTO conversation_personas (conversation_id, persona_id, position)
         VALUES ($1, $2, 0)
         ON CONFLICT (conversation_id, persona_id) DO NOTHING`,
        [conversationId, input.personaId],
      );
    }

    await pool.query(`DELETE FROM messages WHERE conversation_id = $1`, [conversationId]);

    if (conversation.messages.length === 0) {
      continue;
    }

    for (let messageIndex = 0; messageIndex < conversation.messages.length; messageIndex++) {
      const message = conversation.messages[messageIndex];
      const messageTime = resolveSeedMessageTime(
        resolveSeedConversationTime(personaBaseTime, index),
        messageIndex,
      ).toISOString();

      await pool.query(
        `INSERT INTO messages (id, conversation_id, role, content, persona_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          randomUUID(),
          conversationId,
          message.role,
          message.content,
          null,
          messageTime,
        ],
      );
    }
  }
}

async function seedGroupChatsForOrg(pool: Pool, orgId: string): Promise<void> {
  const seedGroupChats = await loadSeedGroupChats(orgId);
  if (!seedGroupChats?.groups?.length) return;

  const hasCreatedAt = await conversationPersonasHasCreatedAt(pool);

  for (const group of seedGroupChats.groups) {
    if (!group.id || group.personaIds.length < 2 || !group.conversations?.length) {
      continue;
    }

    const scopedPersonaIds = group.personaIds.map((baseId) => scopedSeedId(orgId, baseId));
    const personaIdByBase = new Map(
      group.personaIds.map((baseId, index) => [baseId, scopedPersonaIds[index]]),
    );

    await upsertSeedGroupConversations(pool, {
      orgId,
      group,
      scopedPersonaIds,
      personaIdByBase,
      hasCreatedAt,
    });
  }
}

async function upsertSeedGroupConversations(
  pool: Pool,
  input: {
    orgId: string;
    group: SeedGroupChat;
    scopedPersonaIds: string[];
    personaIdByBase: Map<string, string>;
    hasCreatedAt: boolean;
  },
): Promise<void> {
  const keepIds = input.group.conversations.map((conversation) =>
    buildSeedGroupConversationId(input.orgId, input.group.id, conversation.id),
  );

  await cleanupStaleSeedGroupConversations(pool, input.orgId, input.group.id, keepIds);

  const groupBaseTime = resolveSeedGroupConversationBaseTime(input.group.id);
  const styleId = input.group.styleId ?? 'interview_b2b';

  for (let index = 0; index < input.group.conversations.length; index++) {
    const conversation = input.group.conversations[index];
    const conversationId = buildSeedGroupConversationId(
      input.orgId,
      input.group.id,
      conversation.id,
    );
    const title = deriveSeedConversationTitle(conversation.messages);
    const conversationTime = resolveSeedConversationTime(groupBaseTime, index).toISOString();

    await pool.query(
      `INSERT INTO conversations (id, title, persona_id, group_id, mode, style_id, created_at, updated_at)
       VALUES ($1, $2, NULL, $3, 'group', $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         persona_id = EXCLUDED.persona_id,
         group_id = EXCLUDED.group_id,
         mode = EXCLUDED.mode,
         style_id = EXCLUDED.style_id,
         created_at = EXCLUDED.created_at,
         updated_at = EXCLUDED.updated_at`,
      [
        conversationId,
        title,
        input.orgId,
        styleId,
        conversationTime,
        conversationTime,
      ],
    );

    await pool.query(
      `DELETE FROM conversation_personas WHERE conversation_id = $1`,
      [conversationId],
    );

    for (let position = 0; position < input.scopedPersonaIds.length; position++) {
      const personaId = input.scopedPersonaIds[position];
      if (input.hasCreatedAt) {
        await pool.query(
          `INSERT INTO conversation_personas (conversation_id, persona_id, position, created_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (conversation_id, persona_id) DO NOTHING`,
          [conversationId, personaId, position, conversationTime],
        );
      } else {
        await pool.query(
          `INSERT INTO conversation_personas (conversation_id, persona_id, position)
           VALUES ($1, $2, $3)
           ON CONFLICT (conversation_id, persona_id) DO NOTHING`,
          [conversationId, personaId, position],
        );
      }
    }

    await pool.query(`DELETE FROM messages WHERE conversation_id = $1`, [conversationId]);

    for (let messageIndex = 0; messageIndex < conversation.messages.length; messageIndex++) {
      const message = conversation.messages[messageIndex];
      const messageTime = resolveSeedMessageTime(
        resolveSeedConversationTime(groupBaseTime, index),
        messageIndex,
      ).toISOString();
      const scopedMessagePersonaId = resolveScopedSeedMessagePersonaId(
        message,
        input.personaIdByBase,
      );

      await pool.query(
        `INSERT INTO messages (id, conversation_id, role, content, persona_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          randomUUID(),
          conversationId,
          message.role,
          message.content,
          scopedMessagePersonaId,
          messageTime,
        ],
      );
    }
  }
}

function resolveScopedSeedMessagePersonaId(
  message: SeedChatMessage,
  personaIdByBase: Map<string, string>,
): string | null {
  if (message.role !== 'assistant' || !message.personaId) {
    return null;
  }

  return personaIdByBase.get(message.personaId) ?? null;
}

async function cleanupStaleSeedGroupConversations(
  pool: Pool,
  orgId: string,
  groupKey: string,
  keepConversationIds: string[],
): Promise<void> {
  const prefix = `${orgId}::seed-group-chat::${groupKey}::`;

  await pool.query(
    `DELETE FROM messages
     WHERE conversation_id IN (
       SELECT id FROM conversations
       WHERE group_id = $1
         AND id LIKE $2
         AND NOT (id = ANY($3::text[]))
     )`,
    [orgId, `${prefix}%`, keepConversationIds],
  );
  await pool.query(
    `DELETE FROM conversation_personas
     WHERE conversation_id IN (
       SELECT id FROM conversations
       WHERE group_id = $1
         AND id LIKE $2
         AND NOT (id = ANY($3::text[]))
     )`,
    [orgId, `${prefix}%`, keepConversationIds],
  );
  await pool.query(
    `DELETE FROM conversations
     WHERE group_id = $1
       AND id LIKE $2
       AND NOT (id = ANY($3::text[]))`,
    [orgId, `${prefix}%`, keepConversationIds],
  );
}

async function cleanupStaleSeedConversationsForPersona(
  pool: Pool,
  orgId: string,
  personaId: string,
  keepConversationIds: string[],
): Promise<void> {
  const seedChatPrefix = `${personaId}::seed-chat`;
  const seedChatScopedPrefix = `${personaId}::seed-chat::`;

  await pool.query(
    `DELETE FROM messages
     WHERE conversation_id IN (
       SELECT id FROM conversations
       WHERE group_id = $1
         AND persona_id = $2
         AND (id = $3 OR id LIKE $4)
         AND NOT (id = ANY($5::text[]))
     )`,
    [orgId, personaId, seedChatPrefix, `${seedChatScopedPrefix}%`, keepConversationIds],
  );
  await pool.query(
    `DELETE FROM conversation_personas
     WHERE conversation_id IN (
       SELECT id FROM conversations
       WHERE group_id = $1
         AND persona_id = $2
         AND (id = $3 OR id LIKE $4)
         AND NOT (id = ANY($5::text[]))
     )`,
    [orgId, personaId, seedChatPrefix, `${seedChatScopedPrefix}%`, keepConversationIds],
  );
  await pool.query(
    `DELETE FROM conversations
     WHERE group_id = $1
       AND persona_id = $2
       AND (id = $3 OR id LIKE $4)
       AND NOT (id = ANY($5::text[]))`,
    [orgId, personaId, seedChatPrefix, `${seedChatScopedPrefix}%`, keepConversationIds],
  );
}

async function seedProductsForOrg(pool: Pool, orgId: string): Promise<void> {
  const raw = await readSeedResource(orgId, 'products');
  if (!raw) return;

  try {
    const data = JSON.parse(raw) as {
      projects: Array<{
        id: string;
        name: string;
        description?: string;
        ideaDescription?: string;
        problemStatement?: string;
        valueProposition?: string;
        competitiveLandscape?: string;
        salesModel?: string;
        technicalFactors?: string;
        targetAudience?: string;
        personaId?: string | null;
        status?: string;
        evaluation?: unknown;
      }>;
    };
    const now = new Date().toISOString();

    for (const project of data.projects) {
      const personaId = project.personaId
        ? scopedSeedId(orgId, project.personaId)
        : null;

      await pool.query(
        `INSERT INTO product_projects (
          id, name, description, idea_description, problem_statement, value_proposition,
          competitive_landscape, sales_model, technical_factors, target_audience,
          persona_id, group_id, source, status, evaluation, created_at, updated_at
        )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'seed', $13, $14, $15, $16)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           idea_description = EXCLUDED.idea_description,
           problem_statement = EXCLUDED.problem_statement,
           value_proposition = EXCLUDED.value_proposition,
           competitive_landscape = EXCLUDED.competitive_landscape,
           sales_model = EXCLUDED.sales_model,
           technical_factors = EXCLUDED.technical_factors,
           target_audience = EXCLUDED.target_audience,
           persona_id = EXCLUDED.persona_id,
           group_id = EXCLUDED.group_id,
           source = 'seed',
           status = EXCLUDED.status,
           evaluation = EXCLUDED.evaluation,
           updated_at = EXCLUDED.updated_at`,
        [
          scopedSeedId(orgId, project.id),
          project.name,
          project.description ?? '',
          project.ideaDescription ?? '',
          project.problemStatement ?? '',
          project.valueProposition ?? '',
          project.competitiveLandscape ?? '',
          project.salesModel ?? '',
          project.technicalFactors ?? '',
          project.targetAudience ?? '',
          personaId,
          orgId,
          project.status ?? 'draft',
          project.evaluation ? JSON.stringify(project.evaluation) : null,
          now,
          now,
        ],
      );
    }
  } catch {
    // Invalid seed file - products are managed via API.
  }
}

async function readSeedResource(orgId: string, resource: SeedResource): Promise<string | null> {
  const candidates = await resolveSeedFileCandidates(orgId, resource);
  for (const filePath of candidates) {
    try {
      return await readFile(filePath, 'utf-8');
    } catch {
      // Try next candidate path.
    }
  }
  return null;
}

async function seedOrgKnowledge(pool: Pool, orgId: string): Promise<void> {
  const dir = await resolveSeedKnowledgeDir(orgId);
  if (!dir) return;

  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return;
  }

  const mdFiles = entries.filter((f) => extname(f).toLowerCase() === '.md' && !f.startsWith('.'));
  if (mdFiles.length === 0) return;

  const now = new Date().toISOString();
  const { indexMarkdown } = await import('../../modules/knowledge/indexer/text-indexer.js');
  const {
    bm25AddDocuments,
    cosineAddVectors,
  } = await import('../../modules/knowledge/retriever/index.js');

  for (const filename of mdFiles) {
    const docId = scopedSeedId(orgId, `seed-knowledge::${filename}`);
    const content = await readFile(join(dir, filename), 'utf-8');

    await pool.query(
      `INSERT INTO knowledge_documents (id, filename, source_type, status, page_count, size, group_id, created_at)
       VALUES ($1, $2, 'text', 'completed', 0, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET
         filename = EXCLUDED.filename,
         source_type = EXCLUDED.source_type,
         status = EXCLUDED.status,
         size = EXCLUDED.size,
         group_id = EXCLUDED.group_id`,
      [docId, filename, Buffer.byteLength(content), orgId, now],
    );

    const chunks = await indexMarkdown(docId, content, orgId);

    for (const c of chunks) {
      await pool.query(
        `INSERT INTO knowledge_chunks (id, document_id, page_number, content, text_oss_key, image_oss_key, created_at)
         VALUES ($1, $2, $3, $4, $5, NULL, $6)
         ON CONFLICT (id) DO UPDATE SET
           content = EXCLUDED.content,
           text_oss_key = EXCLUDED.text_oss_key`,
        [
          `${docId}:${c.pageNumber}`,
          docId,
          c.pageNumber,
          c.content,
          c.textOssKey,
          now,
        ],
      );
    }

    await pool.query(
      `UPDATE knowledge_documents SET page_count = $1 WHERE id = $2`,
      [chunks.length, docId],
    );

    bm25AddDocuments(
      chunks.map((c) => ({ id: `${docId}:${c.pageNumber}`, content: c.content })),
    );
    await cosineAddVectors(
      orgId,
      chunks.map((c) => ({
        id: `${docId}:${c.pageNumber}`,
        embedding: c.embedding,
        documentId: docId,
        pageNumber: c.pageNumber,
        content: c.content,
      })),
    );
  }

  console.info(`[org-seed] Seeded ${mdFiles.length} knowledge doc(s) for org=${orgId}`);
}

async function seedOrgPersonaDocs(pool: Pool, orgId: string): Promise<void> {
  const dir = await resolveSeedPersonaDocsDir(orgId);
  if (!dir) return;

  let rawEntries: string[];
  try {
    rawEntries = await readdir(dir);
  } catch {
    return;
  }

  // Filter to subdirectories (each = a persona baseId)
  const personaDirs: string[] = [];
  for (const entry of rawEntries) {
    try {
      const s = await stat(join(dir, entry));
      if (s.isDirectory()) personaDirs.push(entry);
    } catch {
      // skip
    }
  }

  if (personaDirs.length === 0) return;

  const now = new Date().toISOString();
  let total = 0;

  for (const personaBaseId of personaDirs) {
    const personaDir = join(dir, personaBaseId);
    const scopedPersonaId = scopedSeedId(orgId, personaBaseId);

    let files: string[];
    try {
      files = await readdir(personaDir);
    } catch {
      continue;
    }

    for (const filename of files) {
      if (extname(filename).toLowerCase() !== '.md' || filename.startsWith('.')) continue;

      const content = await readFile(join(personaDir, filename), 'utf-8');
      const docId = `${scopedPersonaId}::seed-doc::${filename}`;

      await pool.query(
        `INSERT INTO persona_documents (id, persona_id, filename, content, source, created_at)
         VALUES ($1, $2, $3, $4, 'seed', $5)
         ON CONFLICT (id) DO UPDATE SET
           filename = EXCLUDED.filename,
           content = EXCLUDED.content,
           source = 'seed'`,
        [docId, scopedPersonaId, filename, content, now],
      );
      total++;
    }
  }

  console.info(`[org-seed] Seeded ${total} persona doc(s) for org=${orgId}`);
}
