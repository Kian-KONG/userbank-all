import type { Persona } from '../types/persona';
import type { KnowledgeFile, KnowledgeFileSource } from '../types/knowledge';
import type { Conversation } from '../types/chat';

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
    source: (be.source as KnowledgeFileSource) || 'upload',
    uploadedAt: new Date(be.createdAt as string).getTime(),
    summary: (be.errorMessage as string) || (be.summary as string) || undefined,
  };
}

function pickLastAssistantMessage(raw: Record<string, unknown>): string | undefined {
  const candidate =
    raw.lastAssistantMessage ??
    raw.lastAssistantContent ??
    raw.lastMessage ??
    raw.last_message ??
    raw.answerPreview ??
    raw.preview;
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : undefined;
}

export function mapConversation(raw: Record<string, unknown>): Conversation {
  const personaIds = Array.isArray(raw.personaIds)
    ? raw.personaIds.filter((id): id is string => typeof id === 'string' && Boolean(id))
    : undefined;
  const personaId = raw.personaId != null ? String(raw.personaId) : null;
  const mode = raw.mode === 'group' ? 'group' as const : raw.mode === 'single' ? 'single' as const : undefined;

  return {
    id: String(raw.id),
    title: String(raw.title ?? ''),
    lastAssistantMessage: pickLastAssistantMessage(raw),
    personaId,
    personaIds: personaIds ?? (personaId ? [personaId] : []),
    mode: mode ?? (personaIds && personaIds.length > 1 ? 'group' : 'single'),
    styleId: (raw.styleId as Conversation['styleId'])
      ?? (raw.style_id as Conversation['styleId'])
      ?? null,
    createdAt: String(raw.createdAt ?? ''),
    updatedAt: String(raw.updatedAt ?? ''),
  };
}
