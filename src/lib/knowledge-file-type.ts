export type KnowledgeFileKind = 'pptx' | 'pptm' | 'docx' | 'xlsx' | 'pdf' | 'text' | 'other';

export type KnowledgeFileGroup =
  | 'presentation'
  | 'spreadsheet'
  | 'document'
  | 'pdf'
  | 'text'
  | 'other';

export const KNOWLEDGE_FILE_GROUP_ORDER: readonly KnowledgeFileGroup[] = [
  'presentation',
  'spreadsheet',
  'document',
  'pdf',
  'text',
  'other',
] as const;

const TEXT_EXTENSIONS = new Set(['txt', 'md', 'html', 'htm', 'csv', 'json']);

export function fileExtension(filename: string): string {
  const base = filename.split('/').pop() ?? filename;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function knowledgeFileKind(filename: string): KnowledgeFileKind {
  const ext = fileExtension(filename);
  if (ext === 'pptx' || ext === 'ppt') return 'pptx';
  if (ext === 'pptm') return 'pptm';
  if (ext === 'docx' || ext === 'doc') return 'docx';
  if (ext === 'xlsx' || ext === 'xls') return 'xlsx';
  if (ext === 'pdf') return 'pdf';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';
  return 'other';
}

export function knowledgeFileGroup(filename: string): KnowledgeFileGroup {
  switch (knowledgeFileKind(filename)) {
    case 'pptx':
    case 'pptm':
      return 'presentation';
    case 'xlsx':
      return 'spreadsheet';
    case 'docx':
      return 'document';
    case 'pdf':
      return 'pdf';
    case 'text':
      return 'text';
    default:
      return 'other';
  }
}

export function knowledgeFileKindLabelKey(kind: KnowledgeFileKind): string {
  return `knowledge.fileKind.${kind}`;
}

export function knowledgeFileGroupLabelKey(group: KnowledgeFileGroup): string {
  return `knowledge.fileGroup.${group}`;
}

export function compareKnowledgeFilename(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}
