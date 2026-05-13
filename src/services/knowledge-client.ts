import type {
  KnowledgeFile,
  KnowledgeListResponse,
  KnowledgeUploadResponse,
} from '../types/knowledge';
import { MOCK_DELAYS } from '@/mocks/data';
import { apiClient } from './api-client';

// ─── Mock client ────────────────────────────────────────────────────

function delay(ms: number = MOCK_DELAYS.MEDIUM): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

let nextId = 1;
const files: KnowledgeFile[] = [];

export const knowledgeClient = {
  async list(): Promise<KnowledgeListResponse> {
    await delay(MOCK_DELAYS.DEFAULT);
    return {
      files: [...files].sort((a, b) => b.uploadedAt - a.uploadedAt),
      total: files.length,
    };
  },

  async upload(
    file: File,
    onProgress?: (pct: number) => void,
  ): Promise<KnowledgeUploadResponse> {
    const id = `kf-${nextId++}`;
    const knowledgeFile: KnowledgeFile = {
      id,
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      url: URL.createObjectURL(file),
      status: 'uploading',
      uploadedAt: Date.now(),
    };
    files.push(knowledgeFile);

    for (let p = 10; p <= 100; p += 20) {
      await delay(MOCK_DELAYS.PROGRESS_STEP);
      onProgress?.(Math.min(p, 100));
      const idx = files.findIndex((f) => f.id === id);
      if (idx !== -1) {
        files[idx] = { ...files[idx], status: p < 100 ? 'uploading' : 'processing' };
      }
    }

    await delay(MOCK_DELAYS.PROCESSING);
    const idx = files.findIndex((f) => f.id === id);
    if (idx !== -1) {
      files[idx] = {
        ...files[idx],
        status: 'ready',
        summary: `Processed ${file.name} (${formatSize(file.size)}). Ready for RAG indexing.`,
      };
    }

    return { file: files.find((f) => f.id === id)! };
  },

  async delete(id: string): Promise<void> {
    await delay(MOCK_DELAYS.SHORT);
    const idx = files.findIndex((f) => f.id === id);
    if (idx === -1) throw new Error(`File ${id} not found`);
    const file = files[idx];
    if (file.url.startsWith('blob:')) {
      URL.revokeObjectURL(file.url);
    }
    files.splice(idx, 1);
  },
};

// ─── Real API client ────────────────────────────────────────────────

export const realKnowledgeClient = {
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

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
