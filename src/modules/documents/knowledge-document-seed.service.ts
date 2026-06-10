import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { env } from '../../config/env.js';
import { embed } from '../indexing/embedding.client.js';
import { splitText } from '../indexing/splitter.js';
import { upsertVectors } from '../indexing/vectorStore.client.js';
import {
  buildSegmentationContent,
  getSegmentationFilename,
  type PersonaSegment,
} from '../persona/persona-document-seed.service.js';

const SEED_KNOWLEDGE_SEPARATOR = '::seed-knowledge::';

export type KnowledgeDocumentSource = 'seed' | 'upload';
export type SeedKnowledgeDocumentStatus = 'completed' | 'processing';

export interface SeedKnowledgeDocumentSpec {
  id: string;
  filename: string;
  content: string;
  segment: PersonaSegment;
  status: SeedKnowledgeDocumentStatus;
}

function buildSeedKnowledgeDocId(orgId: string, segment: PersonaSegment): string {
  const slug = segment === 'B2B' ? 'b2b-segmentation' : 'b2c-segmentation';
  return `${orgId}${SEED_KNOWLEDGE_SEPARATOR}${slug}`;
}

function zeroVector(): number[] {
  return Array.from({ length: env.VECTOR_STORE_DIMENSION }, () => 0);
}

function buildContentFingerprint(content: string, status: SeedKnowledgeDocumentStatus): string {
  const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
  return `seed:v1:${status}:${hash}`;
}

function segmentationFilenamesForCleanup(): string[] {
  return [
    getSegmentationFilename('B2C'),
    getSegmentationFilename('B2B'),
    'Bosch HC Segmentation B2B Profiles.pdf',
  ];
}

export function buildSeedKnowledgeDocuments(
  orgId: string,
  segments: PersonaSegment[],
): SeedKnowledgeDocumentSpec[] {
  const uniqueSegments = [...new Set(segments)];
  return uniqueSegments.map((segment) => ({
    id: buildSeedKnowledgeDocId(orgId, segment),
    filename: getSegmentationFilename(segment),
    content: buildSegmentationContent(segment),
    segment,
    status: segment === 'B2B' ? 'processing' : 'completed',
  }));
}

async function cleanupDuplicateSegmentationDocuments(
  pool: Pool,
  orgId: string,
  keepIds: string[],
): Promise<void> {
  if (keepIds.length === 0) {
    return;
  }

  const { rows } = await pool.query<{ id: string }>(
    `SELECT id
     FROM documents
     WHERE group_id = $1
       AND filename = ANY($2::text[])
       AND NOT (id = ANY($3::text[]))`,
    [orgId, segmentationFilenamesForCleanup(), keepIds],
  );

  if (rows.length === 0) {
    return;
  }

  const staleIds = rows.map((row) => row.id);
  await pool.query(`DELETE FROM document_chunks WHERE document_id = ANY($1::text[])`, [staleIds]);
  await pool.query(`DELETE FROM tasks WHERE document_id = ANY($1::text[])`, [staleIds]);
  await pool.query(`DELETE FROM documents WHERE id = ANY($1::text[])`, [staleIds]);
}

async function resolveOrgPersonaSegments(pool: Pool, orgId: string): Promise<PersonaSegment[]> {
  const { rows } = await pool.query<{ segment: string | null }>(
    `SELECT DISTINCT traits->>'segment' AS segment
     FROM personas
     WHERE source = 'seed' AND group_id = $1`,
    [orgId],
  );

  const segments: PersonaSegment[] = [];
  for (const row of rows) {
    if (row.segment === 'B2B') {
      segments.push('B2B');
    } else if (row.segment === 'B2C') {
      segments.push('B2C');
    }
  }
  return segments;
}

async function seedKnowledgeDocumentChunks(
  docId: string,
  filename: string,
  content: string,
): Promise<number> {
  const chunks = splitText(content, { chunkSize: 800, chunkOverlap: 80 });
  if (chunks.length === 0) {
    return 0;
  }

  const chunkPayload = chunks.map((chunk) => ({
    content: chunk.content,
    index: chunk.index,
    filename,
  }));

  const vectors = await embed(
    chunkPayload.map((chunk) => chunk.content),
    { softFail: true },
  );
  const resolvedVectors = vectors ?? chunkPayload.map(() => zeroVector());

  await upsertVectors(docId, chunkPayload, resolvedVectors);
  return chunks.length;
}

async function shouldSkipKnowledgeDocumentSeed(
  pool: Pool,
  doc: SeedKnowledgeDocumentSpec,
): Promise<boolean> {
  const fingerprint = buildContentFingerprint(doc.content, doc.status);
  const { rows } = await pool.query<{
    external_id: string | null;
    status: string;
    chunks_count: number | null;
  }>(
    `SELECT external_id, status, chunks_count
     FROM documents
     WHERE id = $1`,
    [doc.id],
  );

  const existing = rows[0];
  if (!existing) {
    return false;
  }

  if (existing.external_id !== fingerprint || existing.status !== doc.status) {
    return false;
  }

  if (doc.status === 'processing') {
    return true;
  }

  return (existing.chunks_count ?? 0) > 0;
}

export async function seedKnowledgeDocumentsForOrg(pool: Pool, orgId: string): Promise<void> {
  const segments = await resolveOrgPersonaSegments(pool, orgId);
  const docs = buildSeedKnowledgeDocuments(orgId, segments);
  const now = new Date().toISOString();
  const keepIds = docs.map((doc) => doc.id);

  if (docs.length === 0) {
    await pool.query(
      `DELETE FROM documents
       WHERE source = 'seed' AND group_id = $1`,
      [orgId],
    );
    return;
  }

  await cleanupDuplicateSegmentationDocuments(pool, orgId, keepIds);

  for (const doc of docs) {
    if (await shouldSkipKnowledgeDocumentSeed(pool, doc)) {
      continue;
    }

    const fingerprint = buildContentFingerprint(doc.content, doc.status);
    const size = Buffer.byteLength(doc.content, 'utf8');

    if (doc.status === 'processing') {
      await pool.query(`DELETE FROM document_chunks WHERE document_id = $1`, [doc.id]);
      await pool.query(`DELETE FROM tasks WHERE document_id = $1`, [doc.id]);
    }

    await pool.query(
      `INSERT INTO documents (
         id, filename, status, chunks_count, storage_path, external_id, error_message,
         size, mime_type, group_id, source, created_at
       )
       VALUES ($1, $2, $3, $4, NULL, $5, NULL, $6, 'application/pdf', $7, 'seed', $8)
       ON CONFLICT (id) DO UPDATE SET
         filename = EXCLUDED.filename,
         status = EXCLUDED.status,
         chunks_count = EXCLUDED.chunks_count,
         storage_path = NULL,
         external_id = EXCLUDED.external_id,
         error_message = NULL,
         size = EXCLUDED.size,
         mime_type = EXCLUDED.mime_type,
         group_id = EXCLUDED.group_id,
         source = 'seed',
         created_at = documents.created_at`,
      [
        doc.id,
        doc.filename,
        doc.status,
        doc.status === 'processing' ? 0 : null,
        fingerprint,
        size,
        orgId,
        now,
      ],
    );

    if (doc.status === 'completed') {
      await seedKnowledgeDocumentChunks(doc.id, doc.filename, doc.content);
    }
  }

  await pool.query(
    `DELETE FROM documents
     WHERE source = 'seed'
       AND group_id = $1
       AND NOT (id = ANY($2::text[]))`,
    [orgId, keepIds],
  );
}

export function isSeedKnowledgeDocumentId(docId: string): boolean {
  return docId.includes(SEED_KNOWLEDGE_SEPARATOR);
}
