import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { db, personaDocuments } from '../../plugins/db.js';
import { eq, desc } from 'drizzle-orm';
import { parseDocument } from '../indexing/document-parser.js';

export type PersonaDocumentSource = 'seed' | 'upload';

export interface PersonaDocumentRow {
  id: string;
  personaId: string;
  filename: string;
  content: string;
  structure: string | null;
  source: PersonaDocumentSource;
  createdAt: string;
}

export interface DocTreeNode {
  title: string;
  anchor: string;
  level: number;
  children: DocTreeNode[];
}

export function extractDocumentStructure(markdown: string): DocTreeNode[] {
  const lines = markdown.split('\n');
  const root: DocTreeNode[] = [];
  const stack: DocTreeNode[] = [];

  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+)/);
    if (!match) continue;
    const level = match[1].length;
    const title = match[2].trim();
    const anchor = title
      .toLowerCase()
      .replace(/[^\w\u4e00-\u9fff\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');

    const node: DocTreeNode = { title, anchor, level, children: [] };

    while (stack.length > 0 && stack[stack.length - 1].level >= level) {
      stack.pop();
    }

    if (stack.length === 0) {
      root.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  }

  return root;
}

export async function uploadPersonaDocument(
  personaId: string,
  filename: string,
  filePath: string,
): Promise<PersonaDocumentRow> {
  const parsed = await parseDocument(filePath);
  const structure = extractDocumentStructure(parsed.markdown);

  const now = new Date().toISOString();
  const row: PersonaDocumentRow = {
    id: randomUUID(),
    personaId,
    filename,
    content: parsed.markdown,
    structure: structure.length > 0 ? JSON.stringify(structure) : null,
    source: 'upload',
    createdAt: now,
  };

  await db.insert(personaDocuments).values(row);
  return row;
}

export async function listPersonaDocuments(personaId: string): Promise<PersonaDocumentRow[]> {
  const rows = await db.select()
    .from(personaDocuments)
    .where(eq(personaDocuments.personaId, personaId))
    .orderBy(desc(personaDocuments.createdAt));
  return rows as PersonaDocumentRow[];
}

export async function getPersonaDocument(docId: string): Promise<PersonaDocumentRow | null> {
  const [doc] = await db.select().from(personaDocuments).where(eq(personaDocuments.id, docId)).limit(1);
  return (doc ?? null) as PersonaDocumentRow | null;
}

export async function deletePersonaDocument(docId: string): Promise<boolean> {
  const doc = await getPersonaDocument(docId);
  if (!doc) return false;
  if (doc.source === 'seed') return false;
  await db.delete(personaDocuments).where(eq(personaDocuments.id, docId));
  return true;
}

function escapeXml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function formatPersonaDocumentsXml(
  docs: Array<Pick<PersonaDocumentRow, 'filename' | 'content'>>,
): string {
  // Escape content too: uploaded documents may contain XML-like tags that
  // would otherwise break out of <document> and inject prompt sections.
  return docs.map((d, i) =>
    `<document id="persona-doc-${i}" title="${escapeXml(d.filename)}">\n${escapeXml(d.content)}\n</document>`
  ).join('\n\n');
}

export async function getPersonaDocumentsContent(personaId: string): Promise<string> {
  const docs = await listPersonaDocuments(personaId);
  if (docs.length === 0) return '';
  return formatPersonaDocumentsXml(docs);
}
