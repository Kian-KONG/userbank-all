import type { Pool } from 'pg';
import { extractDocumentStructure } from './persona-document.service.js';

const SEED_DOC_SEPARATOR = '::seed-doc::';

export type PersonaDocumentSource = 'seed' | 'upload';

export interface SeedPersonaDocumentInput {
  id: string;
  name: string;
  traits: Record<string, unknown>;
}

export interface GeneratedSeedDocument {
  id: string;
  personaId: string;
  filename: string;
  content: string;
  structure: string | null;
  source: PersonaDocumentSource;
  createdAt: string;
}

export type PersonaSegment = 'B2B' | 'B2C';

function resolveSegment(traits: Record<string, unknown>): PersonaSegment {
  return traits.segment === 'B2B' ? 'B2B' : 'B2C';
}

function traitString(traits: Record<string, unknown>, key: string): string {
  const value = traits[key];
  return typeof value === 'string' ? value.trim() : '';
}

function buildSeedDocId(personaId: string, slug: string): string {
  return `${personaId}${SEED_DOC_SEPARATOR}${slug}`;
}

function offsetCreatedAt(base: Date, daysAgo: number): string {
  const date = new Date(base);
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString();
}

function buildInterviewNotesContent(persona: SeedPersonaDocumentInput, segment: PersonaSegment): string {
  const category = traitString(persona.traits, 'category') || 'General';
  const location = traitString(persona.traits, 'location');
  const profession = traitString(persona.traits, 'profession') || traitString(persona.traits, 'jobTitle');
  const needs = traitString(persona.traits, 'needs') || traitString(persona.traits, 'strategicPriorities');
  const problems = traitString(persona.traits, 'problems') || traitString(persona.traits, 'painPoints');

  const heading = segment === 'B2B' ? 'Discovery Call Notes' : 'Interview Notes';
  const lines = [
    `# ${heading}`,
    '',
    `**Participant:** ${persona.name}`,
    `**Profile:** ${category}`,
  ];
  if (location) lines.push(`**Location:** ${location}`);
  if (profession) lines.push(`**Role:** ${profession}`);
  lines.push('', '## Key Takeaways');
  if (needs) lines.push(`- Core needs: ${needs}`);
  if (problems) lines.push(`- Main concerns: ${problems}`);
  lines.push(
    '',
    '## Follow-up',
    segment === 'B2B'
      ? '- Validate channel economics and implementation support expectations in the next stakeholder review.'
      : '- Confirm decision criteria and preferred proof points before the next product walkthrough.',
  );
  return lines.join('\n');
}

function buildCategoryContextContent(persona: SeedPersonaDocumentInput, segment: PersonaSegment): string {
  const category = traitString(persona.traits, 'category') || persona.name;
  const detailProfile = traitString(persona.traits, 'detailProfile');
  const personality = traitString(persona.traits, 'personality');

  const heading = segment === 'B2B' ? `${category} Stakeholder Brief` : `${category} Context`;
  const summary = detailProfile
    ? detailProfile.split('\n').slice(0, 12).join('\n')
    : personality || `Representative ${segment} profile for ${persona.name}.`;

  return [
    `# ${heading}`,
    '',
    `**Persona:** ${persona.name}`,
    `**Segment:** ${segment}`,
    '',
    '## Profile Summary',
    summary,
    '',
    '## Usage Notes',
    segment === 'B2B'
      ? 'Use this brief when preparing partner proposals, channel enablement, and account planning.'
      : 'Use this context when preparing consumer interviews, messaging tests, and journey mapping.',
  ].join('\n');
}

export function getSegmentationFilename(segment: PersonaSegment): string {
  return segment === 'B2B'
    ? 'B2B Partner Segmentation Profiles.pdf'
    : 'Bosch HC Segmentation B2C Profiles.pdf';
}

export function buildSegmentationContent(segment: PersonaSegment): string {
  if (segment === 'B2B') {
    return [
      '# B2B Partner Segmentation Profiles',
      '',
      '## Overview',
      'B2B partner segmentation maps stakeholder roles across the value chain, from distribution and installation to design-led specification.',
      '',
      '## Core Segments',
      '- **Regional dealer:** Margin-focused channel operators balancing supply reliability and installer enablement.',
      '- **Newbie installer:** Field technicians building reputation through predictable commissioning and support.',
      '- **Architect and interior designer:** Specification partners prioritizing design integration and silent, reliable performance.',
      '',
      '## Application',
      'Use this framework to align product positioning, partner programs, and service models with each B2B stakeholder type.',
    ].join('\n');
  }

  return [
    '# Bosch HC Segmentation B2C Profiles',
    '',
    '## Overview',
    'Bosch Home Comfort B2C segmentation groups residential buyers by decision style, risk tolerance, and expected product experience.',
    '',
    '## Core Segments',
    '- **Demanding Achiever:** High-agency buyers seeking best-in-class systems and long-term technological leadership.',
    '- **Skeptic Reassurance Seeker:** Evidence-driven buyers prioritizing warranties, accountability, and service clarity.',
    '- **Informed Pragmatist:** Balanced buyers evaluating ROI, usability, and implementation effort.',
    '- **Interested Comfort Lover:** Lifestyle-oriented buyers favoring effortless comfort and premium aesthetics.',
    '- **Smart Planner:** Long-horizon buyers focused on modularity, upgrade paths, and lifecycle value.',
    '',
    '## Application',
    'Use this framework to tailor messaging, proof points, and solution packaging for each consumer decision profile.',
  ].join('\n');
}

function buildSeedFilenames(persona: SeedPersonaDocumentInput, segment: PersonaSegment): {
  interviewNotes: string;
  categoryContext: string;
  segmentation: string;
} {
  const category = traitString(persona.traits, 'category') || persona.name;
  if (segment === 'B2B') {
    return {
      interviewNotes: 'Discovery Call Notes.doc',
      categoryContext: `${category} Stakeholder Brief.pdf`,
      segmentation: getSegmentationFilename('B2B'),
    };
  }
  return {
    interviewNotes: 'Interview Notes 1.doc',
    categoryContext: `${category} Context.pdf`,
    segmentation: getSegmentationFilename('B2C'),
  };
}

export function buildSeedPersonaDocuments(
  persona: SeedPersonaDocumentInput,
  baseNow: Date = new Date(),
): GeneratedSeedDocument[] {
  const segment = resolveSegment(persona.traits);
  const filenames = buildSeedFilenames(persona, segment);

  const specs = [
    {
      slug: 'interview-notes',
      filename: filenames.interviewNotes,
      content: buildInterviewNotesContent(persona, segment),
      daysAgo: 7,
    },
    {
      slug: 'category-context',
      filename: filenames.categoryContext,
      content: buildCategoryContextContent(persona, segment),
      daysAgo: 14,
    },
    {
      slug: 'segmentation-profile',
      filename: filenames.segmentation,
      content: buildSegmentationContent(segment),
      daysAgo: 21,
    },
  ];

  return specs.map((spec) => {
    const structure = extractDocumentStructure(spec.content);
    return {
      id: buildSeedDocId(persona.id, spec.slug),
      personaId: persona.id,
      filename: spec.filename,
      content: spec.content,
      structure: structure.length > 0 ? JSON.stringify(structure) : null,
      source: 'seed' as const,
      createdAt: offsetCreatedAt(baseNow, spec.daysAgo),
    };
  });
}

export async function seedPersonaDocumentsForOrg(pool: Pool, orgId: string): Promise<void> {
  const { rows } = await pool.query<{ id: string; name: string; traits: Record<string, unknown> | null }>(
    `SELECT id, name, traits
     FROM personas
     WHERE source = 'seed' AND group_id = $1`,
    [orgId],
  );

  if (rows.length === 0) {
    await pool.query(
      `DELETE FROM persona_documents
       WHERE source = 'seed'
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
    const docs = buildSeedPersonaDocuments({
      id: persona.id,
      name: persona.name,
      traits: persona.traits ?? {},
    }, now);

    for (const doc of docs) {
      keepIds.push(doc.id);
      const { rows: existingRows } = await pool.query<{ content: string; filename: string }>(
        `SELECT content, filename FROM persona_documents WHERE id = $1`,
        [doc.id],
      );
      const existing = existingRows[0];
      if (existing?.content === doc.content && existing.filename === doc.filename) {
        continue;
      }

      await pool.query(
        `INSERT INTO persona_documents (id, persona_id, filename, content, structure, source, created_at)
         VALUES ($1, $2, $3, $4, $5, 'seed', $6)
         ON CONFLICT (id) DO UPDATE SET
           persona_id = EXCLUDED.persona_id,
           filename = EXCLUDED.filename,
           content = EXCLUDED.content,
           structure = EXCLUDED.structure,
           source = 'seed',
           created_at = persona_documents.created_at`,
        [doc.id, doc.personaId, doc.filename, doc.content, doc.structure, doc.createdAt],
      );
    }
  }

  await pool.query(
    `DELETE FROM persona_documents
     WHERE source = 'seed'
       AND persona_id = ANY($1::text[])
       AND NOT (id = ANY($2::text[]))`,
    [rows.map((row) => row.id), keepIds],
  );
}

export function isSeedPersonaDocumentId(docId: string): boolean {
  return docId.includes(SEED_DOC_SEPARATOR);
}
