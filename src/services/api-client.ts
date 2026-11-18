import { API_ENDPOINTS, getApiBaseUrl } from '@/constants';
import { fetchWithAuth } from '@/features/auth/fetch-with-auth';
import type { ChatRequest, ChatResponse, Conversation, ConversationMessage, SharedConversation } from '../types/chat';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest, PersonaDocument } from '../types/persona';
import { createError, createHttpError } from '@/lib/errors';
import { parseSharedConversation } from '@/lib/shared-conversation';
import { mapPersona, mapConversation } from './adapters';
import { parseChatSSE, type SSEChunkHandler, type SSEMetaHandler, type SSEToolHandler } from './sse-parser';

const BASE_URL = getApiBaseUrl();

function conversationApiPath(id: string, suffix = ''): string {
  const encodedId = encodeURIComponent(id);
  return `${API_ENDPOINTS.CONVERSATIONS}/${encodedId}${suffix}`;
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  private async ensureOk(response: Response, fallbackMessage: string): Promise<void> {
    if (!response.ok) {
      throw await createHttpError(response, fallbackMessage);
    }
  }

  // ─── Chat (SSE with streaming) ────────────────────────────────

  async chat(
    body: ChatRequest,
    onChunk?: SSEChunkHandler,
    signal?: AbortSignal,
    onMeta?: SSEMetaHandler,
    onTool?: SSEToolHandler,
  ): Promise<ChatResponse> {
    const payload: Record<string, unknown> = {
      messages: body.messages,
    };
    if (body.personaIds && body.personaIds.length > 0) {
      payload.personaIds = body.personaIds;
    } else if (body.personaId) {
      payload.personaId = body.personaId;
    }
    if (body.conversationId) payload.conversationId = body.conversationId;
    if (body.styleId) payload.styleId = body.styleId;
    if (body.model) payload.model = body.model;
    if (body.llmApiUrl) payload.llmApiUrl = body.llmApiUrl;
    if (body.llmApiKey) payload.llmApiKey = body.llmApiKey;

    const res = await fetchWithAuth(this.url(API_ENDPOINTS.CHAT), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    await this.ensureOk(res, 'Unable to send your message right now.');

    const { answer, conversationId, title, citations, evidence, usage, personaResults } = await parseChatSSE(
      res,
      onChunk,
      signal,
      onMeta,
      onTool,
    );

    return { answer, citations, evidence, usage, conversationId, title, personaResults };
  }

  // ─── Personas ─────────────────────────────────────────────────

  async listPersonas(): Promise<Persona[]> {
    const res = await fetchWithAuth(this.url(API_ENDPOINTS.PERSONAS));
    await this.ensureOk(res, 'Failed to load personas.');
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.personas || [];
    return list.map(mapPersona);
  }

  async createPersona(req: CreatePersonaRequest): Promise<Persona> {
    const res = await fetchWithAuth(this.url(API_ENDPOINTS.PERSONAS), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: req.name,
        systemPrompt: req.systemPrompt,
        description: req.description,
        model: req.model,
        temperature: req.temperature,
        avatar: req.avatar,
        newsEnabled: req.newsEnabled,
        traits: req.traits,
        context: req.context,
      }),
    });
    await this.ensureOk(res, 'Failed to create persona.');
    return mapPersona(await res.json());
  }

  async updatePersona(id: string, req: UpdatePersonaRequest): Promise<Persona> {
    const body: Record<string, unknown> = {};
    if (req.name !== undefined) body.name = req.name;
    if (req.systemPrompt !== undefined) body.systemPrompt = req.systemPrompt;
    if (req.description !== undefined) body.description = req.description;
    if (req.model !== undefined) body.model = req.model;
    if (req.temperature !== undefined) body.temperature = req.temperature;
    if (req.avatar !== undefined) body.avatar = req.avatar;
    if (req.newsEnabled !== undefined) body.newsEnabled = req.newsEnabled;
    if (req.traits !== undefined) body.traits = req.traits;
    if (req.context !== undefined) body.context = req.context;

    const res = await fetchWithAuth(`${this.url(API_ENDPOINTS.PERSONAS)}/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    await this.ensureOk(res, 'Failed to update persona.');
    return mapPersona(await res.json());
  }

  async deletePersona(id: string): Promise<void> {
    const res = await fetchWithAuth(`${this.url(API_ENDPOINTS.PERSONAS)}/${id}`, {
      method: 'DELETE',
    });
    await this.ensureOk(res, 'Failed to delete persona.');
  }

  // ─── Persona Documents ────────────────────────────────────────

  async listPersonaDocuments(personaId: string): Promise<PersonaDocument[]> {
    const res = await fetchWithAuth(`${this.url(API_ENDPOINTS.PERSONAS)}/${personaId}/documents`);
    await this.ensureOk(res, 'Failed to load persona documents.');
    const data = await res.json();
    return (data as PersonaDocument[]).map((d) => ({
      ...d,
      structure: typeof d.structure === 'string' ? JSON.parse(d.structure) : d.structure,
    }));
  }

  async uploadPersonaDocument(personaId: string, file: File, onProgress?: (pct: number) => void): Promise<PersonaDocument> {
    const formData = new FormData();
    formData.append('file', file);
    onProgress?.(10);

    const res = await fetchWithAuth(`${this.url(API_ENDPOINTS.PERSONAS)}/${personaId}/documents/upload`, {
      method: 'POST',
      body: formData,
    });
    onProgress?.(90);

    await this.ensureOk(res, 'Failed to upload the document.');
    onProgress?.(100);
    const data = await res.json();
    return { ...data, structure: typeof data.structure === 'string' ? JSON.parse(data.structure) : data.structure } as PersonaDocument;
  }

  async deletePersonaDocument(personaId: string, docId: string): Promise<void> {
    const res = await fetchWithAuth(`${this.url(API_ENDPOINTS.PERSONAS)}/${personaId}/documents/${docId}`, {
      method: 'DELETE',
    });
    await this.ensureOk(res, 'Failed to delete the document.');
  }

  // ─── Conversations ────────────────────────────────────────────

  async listConversations(): Promise<Conversation[]> {
    const res = await fetchWithAuth(this.url(API_ENDPOINTS.CONVERSATIONS));
    await this.ensureOk(res, 'Failed to load conversations.');
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.conversations as unknown[]) ?? [];
    return list.map((item) => mapConversation(item as Record<string, unknown>));
  }

  async getConversationMessages(id: string, signal?: AbortSignal): Promise<ConversationMessage[]> {
    const res = await fetchWithAuth(this.url(conversationApiPath(id, '/messages')), { signal });
    await this.ensureOk(res, 'Failed to load the conversation.');
    return res.json();
  }

  async deleteConversation(id: string): Promise<void> {
    const res = await fetchWithAuth(this.url(conversationApiPath(id)), {
      method: 'DELETE',
    });
    await this.ensureOk(res, 'Failed to delete the conversation.');
  }

  // ─── Share ─────────────────────────────────────────────────────

  async shareConversation(id: string): Promise<{ shareId: string; url: string }> {
    const res = await fetchWithAuth(this.url(conversationApiPath(id, '/share')), { method: 'POST' });
    await this.ensureOk(res, 'Failed to create a share link.');
    return res.json();
  }

  async unshareConversation(id: string): Promise<void> {
    const res = await fetchWithAuth(this.url(conversationApiPath(id, '/share')), { method: 'DELETE' });
    await this.ensureOk(res, 'Failed to remove the share link.');
  }

  async getSharedConversation(shareId: string): Promise<SharedConversation> {
    const res = await fetch(this.url(`/shared/${encodeURIComponent(shareId)}`));
    await this.ensureOk(res, 'Failed to load the shared conversation.');
    const parsed = parseSharedConversation(await res.json());
    if (!parsed) {
      throw createError('The shared conversation payload is invalid.', { code: 'server' });
    }
    return parsed;
  }

  // ─── Contact ───────────────────────────────────────────────────

  private async postContact(
    path: string,
    body: unknown,
    fallbackMessage: string,
  ): Promise<{ ok: true }> {
    const res = await fetchWithAuth(this.url(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    await this.ensureOk(res, fallbackMessage);
    return res.json();
  }

  async contactBmcUx(body: { conversationId: string; message: string }): Promise<{ ok: true }> {
    return this.postContact(
      API_ENDPOINTS.CONTACT_BMC_UX,
      body,
      'Unable to send your BMC/UX request right now.',
    );
  }

  async contactFeedback(body: { message: string; page?: string }): Promise<{ ok: true }> {
    return this.postContact(
      API_ENDPOINTS.CONTACT_FEEDBACK,
      body,
      'Unable to send your feedback right now.',
    );
  }
}

export const apiClient = new ApiClient(BASE_URL);
