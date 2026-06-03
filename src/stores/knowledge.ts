import { create } from 'zustand';
import type { KnowledgeFile, KnowledgeStatus } from '@/types/knowledge';
import { knowledgeClient } from '@/services/knowledge-client';

interface KnowledgeState {
  files: KnowledgeFile[];
  status: KnowledgeStatus;
  initialized: boolean;
  error: string | null;
  uploadProgress: number | null;
  fetchFiles: () => Promise<void>;
  uploadFile: (file: File) => Promise<KnowledgeFile>;
  deleteFile: (id: string) => Promise<void>;
}

export const useKnowledgeStore = create<KnowledgeState>((set, get) => ({
  files: [],
  status: 'idle',
  initialized: false,
  error: null,
  uploadProgress: null,

  fetchFiles: async () => {
    const { initialized } = get();
    if (!initialized) {
      set({ status: 'loading', error: null });
    } else {
      set({ error: null });
    }
    try {
      const res = await knowledgeClient.list();
      set({ files: res.files, status: 'idle', initialized: true });
    } catch (e) {
      set({
        error: e instanceof Error ? e.message : 'Failed to load files',
        status: initialized ? 'idle' : 'error',
        initialized: true,
      });
    }
  },

  uploadFile: async (file) => {
    set({ status: 'uploading', error: null, uploadProgress: 0 });

    try {
      const res = await knowledgeClient.upload(file, (pct) => {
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
      await knowledgeClient.delete(id);
      set((s) => ({ files: s.files.filter((f) => f.id !== id) }));
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Delete failed' });
    }
  },
}));
