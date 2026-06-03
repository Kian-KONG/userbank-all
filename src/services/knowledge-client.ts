import type { KnowledgeListResponse, KnowledgeUploadResponse, DocumentChunk, PaginatedChunks } from '../types/knowledge';
import { apiClient } from './api-client';
import { getAuthToken } from '../stores/auth';
import { createHttpError } from '@/lib/errors';

function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const knowledgeClient = {
  async list(): Promise<KnowledgeListResponse> {
    const docs = await apiClient.listDocuments();
    return { files: docs, total: docs.length };
  },

  async upload(
    file: File,
    onProgress?: (pct: number) => void,
  ): Promise<KnowledgeUploadResponse> {
    return apiClient.uploadDocument(file, onProgress);
  },

  async delete(id: string): Promise<void> {
    return apiClient.deleteDocument(id);
  },

  async getChunks(docId: string, page = 1, pageSize = 10): Promise<PaginatedChunks> {
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    const res = await fetch(`${baseUrl}/documents/${docId}/chunks?${params}`, { headers: authHeaders() });
    if (!res.ok) throw await createHttpError(res, 'Failed to load document chunks.');
    return res.json();
  },

  async updateChunk(docId: string, chunkIndex: number, content: string): Promise<DocumentChunk> {
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
    const res = await fetch(`${baseUrl}/documents/${docId}/chunks/${chunkIndex}`, {
      method: 'PUT',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    if (!res.ok) throw await createHttpError(res, 'Failed to update the document chunk.');
    return res.json();
  },
};
