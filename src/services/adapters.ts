import type { Persona } from '../types/persona';
import type { KnowledgeFile } from '../types/knowledge';

export function mapPersona(be: Record<string, unknown>): Persona {
  return {
    id: be.id as string,
    name: be.name as string,
    description: (be.description as string) || '',
    systemPrompt: (be.systemPrompt as string) || '',
    model: (be.model as string) || undefined,
    temperature: typeof be.temperature === 'number' ? be.temperature : undefined,
    avatar: be.avatar as string | undefined,
    traits: (be.traits as Persona['traits']) || undefined,
    context: (be.context as Persona['context']) || undefined,
    newsEnabled: Boolean(be.newsEnabled),
    source: be.source as string | undefined,
    createdAt: new Date(be.createdAt as string).getTime(),
    updatedAt: new Date(be.updatedAt as string).getTime(),
  };
}

export function mapDocument(be: Record<string, unknown>): KnowledgeFile {
  const statusMap: Record<string, KnowledgeFile['status']> = {
    pending: 'uploading',
    processing: 'processing',
    completed: 'ready',
    failed: 'error',
  };
  return {
    id: be.id as string,
    name: (be.filename as string) || (be.name as string) || '',
    size: (be.size as number) || 0,
    type: (be.mimeType as string) || (be.type as string) || '',
    url: (be.url as string) || (be.storagePath as string) || '',
    status: statusMap[be.status as string] || 'uploading',
    uploadedAt: new Date(be.createdAt as string).getTime(),
    summary: (be.errorMessage as string) || (be.summary as string) || undefined,
  };
}
