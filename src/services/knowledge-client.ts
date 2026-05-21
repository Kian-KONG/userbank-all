import type { KnowledgeListResponse, KnowledgeUploadResponse } from '../types/knowledge';
import { apiClient } from './api-client';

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
};
