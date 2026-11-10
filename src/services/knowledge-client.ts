import { fetchWithAuth } from '@/features/auth/fetch-with-auth';
import { createHttpError } from '@/lib/errors';
import type { KnowledgeDocument } from '../types/knowledge';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

function url(path: string): string {
  return `${BASE_URL}${path}`;
}

async function ensureOk(response: Response, fallbackMessage: string): Promise<void> {
  if (!response.ok) {
    throw await createHttpError(response, fallbackMessage);
  }
}

export const knowledgeClient = {
  async listDocuments(): Promise<KnowledgeDocument[]> {
    const res = await fetchWithAuth(url('/documents'));
    await ensureOk(res, 'Failed to load documents.');
    return res.json();
  },
};
