import { create } from 'zustand';
import type { KnowledgeFile, KnowledgeStatus } from '@/types/knowledge';
import { knowledgeClient, realKnowledgeClient } from '@/services/knowledge-client';
import { getApiBaseUrl } from '@/constants';

const isMock = import.meta.env.VITE_ENABLE_MOCK === 'true' || (import.meta.env.DEV && !getApiBaseUrl());
const client = isMock ? knowledgeClient : realKnowledgeClient;

interface KnowledgeState {
  files: KnowledgeFile[];
  status: KnowledgeStatus;
  error: string | null;
  uploadProgress: number | null;
  fetchFiles: () => Promise<void>;
  uploadFile: (file: File) => Promise<KnowledgeFile>;
  deleteFile: (id: string) => Promise<void>;
}

export const useKnowledgeStore = create<KnowledgeState>((set) => ({
  files: [],
  status: 'idle',
  error: null,
  uploadProgress: null,

  fetchFiles: async () => {
    set({ status: 'loading', error: null });
    try {
      const res = await client.list();
      set({ files: res.files, status: 'idle' });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Failed to load files', status: 'error' });
    }
  },

  uploadFile: async (file) => {
    set({ status: 'uploading', error: null, uploadProgress: 0 });

    try {
      const res = await client.upload(file, (pct) => {
        useKnowledgeStore.setState({ uploadProgress: pct });
      });
      set((s) => ({ files: [res.file, ...s.files], status: 'idle', uploadProgress: null }));
      return res.file;
    } catch (e) {
      set({
        error: e instanceof Error ? e.message : 'Upload failed',
        status: 'error',
        uploadProgress: null,
      });
      throw e;
    }
  },

  deleteFile: async (id) => {
    set({ error: null });
    try {
      await client.delete(id);
      set((s) => ({ files: s.files.filter((f) => f.id !== id) }));
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Delete failed' });
    }
  },
}));
