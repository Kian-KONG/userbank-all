import type { ChatRequest, ChatResponse, Citation, Usage, Conversation, ConversationMessage } from '../types/chat';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest, PersonaDocument } from '../types/persona';
import type { KnowledgeFile, KnowledgeUploadResponse } from '../types/knowledge';
import type { ProductChatResponse, MediaUploadResponse } from '../types/product';
import { API_ENDPOINTS, getApiBaseUrl } from '@/constants';

const BASE_URL = getApiBaseUrl();

// ─── SSE Parsing ──────────────────────────────────────────────────

interface SSEChatResult {
  answer: string;
  conversationId?: string;
  citations: Citation[];
  usage: Usage;
}

async function parseChatSSE(
  response: Response,
  onChunk?: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<SSEChatResult> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let answer = '';
  let conversationId: string | undefined;
  let citations: Citation[] = [];
  let usage: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  let errorMessage: string | undefined;

  let buffer = '';

  const processEvent = (eventText: string) => {
    const lines = eventText.split('\n');
    let eventType = '';

    for (const line of lines) {
      if (line.startsWith('event: ')) {
        eventType = line.slice(7).trim();
        continue;
      }
      if (!line.startsWith('data: ')) continue;

      const raw = line.slice(6);
      if (raw === '[DONE]') continue;

      try {
        const parsed = JSON.parse(raw);

        switch (eventType) {
          case 'meta':
            if (parsed.conversationId) conversationId = parsed.conversationId;
            break;
          case 'result':
            if (parsed.citations) citations = parsed.citations;
            if (parsed.usage) usage = parsed.usage;
            break;
          case 'error':
            errorMessage = parsed.error || 'Unknown server error';
            break;
          default:
            // Untyped data event = streaming chunk
            if (parsed.chunk) {
              answer += parsed.chunk;
              onChunk?.(parsed.chunk);
            }
        }
      } catch {
        // skip unparseable data
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    if (signal?.aborted) break;

    buffer += value;

    // Split on double newline (SSE event separator)
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      if (part.trim()) processEvent(part);
    }
  }

  // Process any remaining buffer
  if (buffer.trim()) processEvent(buffer);

  if (errorMessage) {
    throw new Error(errorMessage);
  }

  return { answer, conversationId, citations, usage };
}

// ─── Data Adapters ────────────────────────────────────────────────

function mapPersona(be: Record<string, unknown>): Persona {
  return {
    id: be.id as string,
    name: be.name as string,
    description: (be.description as string) || '',
    systemPrompt: (be.systemPrompt as string) || '',
    model: (be.model as string) || undefined,
    temperature: typeof be.temperature === 'number' ? be.temperature : undefined,
    avatar: be.avatar as string | undefined,
    createdAt: new Date(be.createdAt as string).getTime(),
    updatedAt: new Date(be.updatedAt as string).getTime(),
  };
}

function mapDocument(be: Record<string, unknown>): KnowledgeFile {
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
    type: (be.type as string) || '',
    url: (be.url as string) || (be.storagePath as string) || '',
    status: statusMap[be.status as string] || 'uploading',
    uploadedAt: new Date(be.createdAt as string).getTime(),
    summary: (be.summary as string) || (be.errorMessage as string) || undefined,
  };
}

// ─── API Client ───────────────────────────────────────────────────

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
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
    if (body.personaId) payload.personaId = body.personaId;
    if (body.conversationId) payload.conversationId = body.conversationId;
    if (body.collection_id) payload.collection_id = body.collection_id;

    const res = await fetch(this.url(API_ENDPOINTS.CHAT), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Chat request failed (${res.status}): ${text}`);
    }

    const { answer, conversationId, citations, usage } = await parseChatSSE(res, onChunk, signal);

    return { answer, citations, usage, conversationId };
  }

  // ─── Personas ─────────────────────────────────────────────────

  async listPersonas(): Promise<Persona[]> {
    const res = await fetch(this.url(API_ENDPOINTS.PERSONAS));
    if (!res.ok) throw new Error(`Failed to list personas (${res.status})`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.personas || [];
    return list.map(mapPersona);
  }

  async createPersona(req: CreatePersonaRequest): Promise<Persona> {
    const res = await fetch(this.url(API_ENDPOINTS.PERSONAS), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: req.name,
        systemPrompt: req.systemPrompt,
        description: req.description,
        model: req.model,
        temperature: req.temperature,
        avatar: req.avatar,
      }),
    });
    if (!res.ok) throw new Error(`Failed to create persona (${res.status})`);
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

    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Failed to update persona (${res.status})`);
    return mapPersona(await res.json());
  }

  async deletePersona(id: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 204) {
      throw new Error(`Failed to delete persona (${res.status})`);
    }
  }

  // ─── Persona Documents ────────────────────────────────────────

  async listPersonaDocuments(personaId: string): Promise<PersonaDocument[]> {
    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${personaId}/documents`);
    if (!res.ok) throw new Error(`Failed to list persona documents (${res.status})`);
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
      body: formData,
    });
    onProgress?.(90);

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Upload failed (${res.status}): ${text}`);
    }
    onProgress?.(100);
    const data = await res.json();
    return { ...data, structure: typeof data.structure === 'string' ? JSON.parse(data.structure) : data.structure } as PersonaDocument;
  }

  async deletePersonaDocument(personaId: string, docId: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.PERSONAS)}/${personaId}/documents/${docId}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 204) {
      throw new Error(`Failed to delete document (${res.status})`);
    }
  }

  // ─── Documents ────────────────────────────────────────────────

  async listDocuments(): Promise<KnowledgeFile[]> {
    const res = await fetch(this.url(API_ENDPOINTS.DOCUMENTS));
    if (!res.ok) throw new Error(`Failed to list documents (${res.status})`);
    const data = await res.json();
    return (Array.isArray(data) ? data : data.files || []).map(mapDocument);
  }

  async uploadDocument(file: File, onProgress?: (pct: number) => void): Promise<KnowledgeUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch(this.url(API_ENDPOINTS.DOCUMENTS_UPLOAD), {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Upload failed (${res.status}): ${text}`);
    }

    const { taskId } = await res.json();
    onProgress?.(30);

    // Poll for indexing completion (up to 60 seconds)
    let attempts = 0;
    const maxAttempts = 60;
    while (attempts < maxAttempts) {
      await new Promise((r) => setTimeout(r, 1000));
      const statusRes = await fetch(this.url(`${API_ENDPOINTS.DOCUMENTS_STATUS}/${taskId}`));
      if (!statusRes.ok) break;
      const status = await statusRes.json();
      onProgress?.(30 + Math.min(attempts / maxAttempts, 1) * 70);

      if (status.status === 'completed') {
        onProgress?.(100);
        return { file: mapDocument(status) };
      }
      if (status.status === 'failed') {
        throw new Error(status.errorMessage || 'Indexing failed');
      }
      attempts++;
    }

    // Return what we have after polling
    const statusRes = await fetch(this.url(`${API_ENDPOINTS.DOCUMENTS_STATUS}/${taskId}`));
    const finalStatus = await statusRes.json();
    onProgress?.(100);
    return { file: mapDocument(finalStatus) };
  }

  async deleteDocument(id: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.DOCUMENTS)}/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 204) {
      throw new Error(`Failed to delete document (${res.status})`);
    }
  }

  // ─── Conversations ────────────────────────────────────────────

  async listConversations(): Promise<Conversation[]> {
    const res = await fetch(this.url(API_ENDPOINTS.CONVERSATIONS));
    if (!res.ok) throw new Error(`Failed to list conversations (${res.status})`);
    return res.json();
  }

  async getConversationMessages(id: string): Promise<ConversationMessage[]> {
    const res = await fetch(`${this.url(API_ENDPOINTS.CONVERSATIONS)}/${id}/messages`);
    if (!res.ok) throw new Error(`Failed to get messages (${res.status})`);
    return res.json();
  }

  async deleteConversation(id: string): Promise<void> {
    const res = await fetch(`${this.url(API_ENDPOINTS.CONVERSATIONS)}/${id}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 204) {
      throw new Error(`Failed to delete conversation (${res.status})`);
    }
  }

  // ─── Product ──────────────────────────────────────────────────

  async uploadMedia(file: File): Promise<MediaUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch(this.url(API_ENDPOINTS.PRODUCT_MEDIA_UPLOAD), {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Media upload failed (${res.status}): ${text}`);
    }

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
  }): Promise<ProductChatResponse> {
    const res = await fetch(this.url(API_ENDPOINTS.PRODUCT_CHAT), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Product chat failed (${res.status}): ${text}`);
    }

    const { answer } = await parseChatSSE(res);

    return {
      answer,
      citations: [],
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    };
  }
}

export const apiClient = new ApiClient(BASE_URL);
