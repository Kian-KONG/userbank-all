import { API_ENDPOINTS, getApiBaseUrl } from '@/constants';
import { getAuthToken } from '../stores/auth';
import type { ChatRequest, ChatResponse, Conversation, ConversationMessage } from '../types/chat';
import type { KnowledgeFile, KnowledgeUploadResponse } from '../types/knowledge';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest, PersonaDocument } from '../types/persona';
import type { ProductChatResponse, MediaUploadResponse } from '../types/product';
import { createError, createHttpError } from '@/lib/errors';
import { mapPersona, mapDocument, mapConversation } from './adapters';
import { parseChatSSE } from './sse-parser';

const BASE_URL = getApiBaseUrl();

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  private authHeaders(): Record<string, string> {
    const token = getAuthToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  }

  private async ensureOk(response: Response, fallbackMessage: string): Promise<void> {
    if (!response.ok) {
      throw await createHttpError(response, fallbackMessage);
    }
  }

  // ─── Chat (SSE with streaming) ────────────────────────────────

  async chat(
    body: ChatRequest,
    onChunk?: (chunk: string) => void,
    signal?: AbortSignal,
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
    if (body.collection_id) payload.collection_id = body.collection_id;
    if (body.styleId) payload.styleId = body.styleId;

    const res = await fetch(this.url(API_ENDPOINTS.CHAT), {
      method: 'POST',
      headers: { ...this.authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    await this.ensureOk(res, 'Unable to send your message right now.');

    const { answer, conversationId, title, citations, usage, personaResults } = await parseChatSSE(res, onChunk, signal);

    return { answer, citations, usage, conversationId, title, personaResults };
  }

  // ─── Personas ─────────────────────────────────────────────────

  async listPersonas(): Promise<Persona[]> {
    const res = await fetch(this.url(API_ENDPOINTS.PERSONAS), { headers: this.authHeaders() });
    await this.ensureOk(res, 'Failed to load personas.');
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.personas || [];
    return list.map(mapPersona);
  }

  async createPersona(req: CreatePersonaRequest): Promise<Persona> {
    const res = await fetch(this.url(API_ENDPOINTS.PERSONAS), {
      method: 'POST',
      headers: { ...this.authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: req.name,
        systemPrompt: req.systemPrompt,
        description: req.description,
        model: req.model,
        temperature: req.temperature,
        avatar: req.avatar,
        newsEnabled: req.newsEnabled,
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
    if (req.context !== undefined) body.context = req.context;

    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${id}`, {
      method: 'PUT',
      headers: { ...this.authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    await this.ensureOk(res, 'Failed to update persona.');
    return mapPersona(await res.json());
  }

  async deletePersona(id: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${id}`, {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    await this.ensureOk(res, 'Failed to delete persona.');
  }

  // ─── Persona Documents ────────────────────────────────────────

  async listPersonaDocuments(personaId: string): Promise<PersonaDocument[]> {
    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${personaId}/documents`, { headers: this.authHeaders() });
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

    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${personaId}/documents/upload`, {
      method: 'POST',
      headers: this.authHeaders(),
      body: formData,
    });
    onProgress?.(90);

    await this.ensureOk(res, 'Failed to upload the document.');
    onProgress?.(100);
    const data = await res.json();
    return { ...data, structure: typeof data.structure === 'string' ? JSON.parse(data.structure) : data.structure } as PersonaDocument;
  }

  async deletePersonaDocument(personaId: string, docId: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${personaId}/documents/${docId}`, {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    await this.ensureOk(res, 'Failed to delete the document.');
  }

  // ─── Documents ────────────────────────────────────────────────

  async listDocuments(): Promise<KnowledgeFile[]> {
    const res = await fetch(this.url(API_ENDPOINTS.DOCUMENTS), { headers: this.authHeaders() });
    await this.ensureOk(res, 'Failed to load documents.');
    const data = await res.json();
    return (Array.isArray(data) ? data : data.files || []).map(mapDocument);
  }

  async uploadDocument(file: File, onProgress?: (pct: number) => void): Promise<KnowledgeUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch(this.url(API_ENDPOINTS.DOCUMENTS_UPLOAD), {
      method: 'POST',
      body: formData,
      headers: this.authHeaders(),
    });

    await this.ensureOk(res, 'Failed to upload the document.');

    const { taskId } = await res.json();
    onProgress?.(30);

    // Poll for indexing completion (up to 60 seconds)
    let attempts = 0;
    const maxAttempts = 60;
    while (attempts < maxAttempts) {
      await new Promise((r) => setTimeout(r, 1000));
      const statusRes = await fetch(this.url(`${API_ENDPOINTS.DOCUMENTS_STATUS}/${taskId}`), { headers: this.authHeaders() });
      if (!statusRes.ok) break;
      const status = await statusRes.json();
      onProgress?.(30 + Math.min(attempts / maxAttempts, 1) * 70);

      if (status.status === 'completed') {
        onProgress?.(100);
        return { file: mapDocument(status) };
      }
      if (status.status === 'failed') {
        throw createError(status.errorMessage || 'Document indexing failed.', {
          code: 'server',
          retriable: true,
        });
      }
      attempts++;
    }

    // Return what we have after polling
    const statusRes = await fetch(this.url(`${API_ENDPOINTS.DOCUMENTS_STATUS}/${taskId}`), { headers: this.authHeaders() });
    await this.ensureOk(statusRes, 'Failed to read document indexing status.');
    const finalStatus = await statusRes.json();
    onProgress?.(100);
    return { file: mapDocument(finalStatus) };
  }

  async deleteDocument(id: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.DOCUMENTS)}/${id}`, {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    await this.ensureOk(res, 'Failed to delete the document.');
  }

  // ─── Conversations ────────────────────────────────────────────

  async listConversations(): Promise<Conversation[]> {
    const res = await fetch(this.url(API_ENDPOINTS.CONVERSATIONS), { headers: this.authHeaders() });
    await this.ensureOk(res, 'Failed to load conversations.');
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.conversations as unknown[]) ?? [];
    return list.map((item) => mapConversation(item as Record<string, unknown>));
  }

  async getConversationMessages(id: string): Promise<ConversationMessage[]> {
    const res = await fetch(`${this.url(API_ENDPOINTS.CONVERSATIONS)}/${id}/messages`, { headers: this.authHeaders() });
    await this.ensureOk(res, 'Failed to load the conversation.');
    return res.json();
  }

  async deleteConversation(id: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.CONVERSATIONS)}/${id}`, {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    await this.ensureOk(res, 'Failed to delete the conversation.');
  }

  // ─── Product ──────────────────────────────────────────────────

  async uploadMedia(file: File): Promise<MediaUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch(this.url(API_ENDPOINTS.PRODUCT_MEDIA_UPLOAD), {
      method: 'POST',
      body: formData,
      headers: this.authHeaders(),
    });

    await this.ensureOk(res, 'Failed to upload the media file.');

    const data = await res.json();
    const ext = file.name.split('.').pop()?.toLowerCase();
    return {
      id: (data.mediaId as string) || (data.id as string) || '',
      url: (data.url as string) || '',
      type: ext && ['mp4', 'mov', 'webm', 'avi'].includes(ext) ? 'video' : 'image',
      name: (data.filename as string) || file.name,
    };
  }

  async productChat(body: {
    messages: { role: string; content: string }[];
    personaId?: string;
    productId?: string;
    media_ids?: string[];
    collection_id?: string;
  }): Promise<ProductChatResponse> {
    const res = await fetch(this.url(API_ENDPOINTS.PRODUCT_CHAT), {
      method: 'POST',
      headers: { ...this.authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    await this.ensureOk(res, 'Unable to send your product chat message right now.');

    const { answer, citations, usage } = await parseChatSSE(res);

    return {
      answer,
      citations: citations || [],
      usage: usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    };
  }

  // ─── Share ─────────────────────────────────────────────────────

  async shareConversation(id: string): Promise<{ shareId: string; url: string }> {
    const res = await fetch(`${this.url(API_ENDPOINTS.CONVERSATIONS)}/${id}/share`, { method: 'POST', headers: this.authHeaders() });
    await this.ensureOk(res, 'Failed to create a share link.');
    return res.json();
  }

  async unshareConversation(id: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.CONVERSATIONS)}/${id}/share`, { method: 'DELETE', headers: this.authHeaders() });
    await this.ensureOk(res, 'Failed to remove the share link.');
  }

  async getSharedConversation(shareId: string): Promise<any> {
    const res = await fetch(this.url(`/shared/${shareId}`), { headers: this.authHeaders() });
    await this.ensureOk(res, 'Failed to load the shared conversation.');
    return res.json();
  }
}

export const apiClient = new ApiClient(BASE_URL);
