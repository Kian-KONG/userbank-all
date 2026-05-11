import { useState, useEffect, useCallback } from 'react';
import type { KnowledgeFile, KnowledgeStatus } from '../types/knowledge';
import { knowledgeClient } from '../services/knowledge-client';

export function useKnowledge() {
  const [files, setFiles] = useState<KnowledgeFile[]>([]);
  const [status, setStatus] = useState<KnowledgeStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const fetchFiles = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const res = await knowledgeClient.list();
      setFiles(res.files);
      setStatus('idle');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load files');
      setStatus('error');
    }
  }, []);

  const uploadFile = useCallback(async (file: File) => {
    setStatus('uploading');
    setError(null);
    setUploadProgress(0);

    try {
      const res = await knowledgeClient.upload(file, (pct) => {
        setUploadProgress(pct);
      });
      setFiles((prev) => [res.file, ...prev]);
      setStatus('idle');
      setUploadProgress(null);
      return res.file;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
      setStatus('error');
      setUploadProgress(null);
      throw e;
    }
  }, []);

  const deleteFile = useCallback(async (id: string) => {
    setError(null);
    try {
      await knowledgeClient.delete(id);
      setFiles((prev) => prev.filter((f) => f.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed');
    }
  }, []);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  return {
    files,
    status,
    error,
    uploadProgress,
    uploadFile,
    deleteFile,
    refresh: fetchFiles,
  };
}
