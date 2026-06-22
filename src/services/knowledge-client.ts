import { fetchWithAuth } from '@/features/auth/fetch-with-auth';
import { createHttpError } from '@/lib/errors';
import type {
  KnowledgeDocument,
  KnowledgeDocumentDetail,
  KnowledgeDocumentUploadResponse,
  KnowledgeDocumentStatusResponse,
} from '../types/knowledge';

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

  async getDocument(id: string): Promise<KnowledgeDocumentDetail> {
    const res = await fetchWithAuth(url(`/documents/${id}`));
    await ensureOk(res, 'Failed to load the document.');
    return res.json();
  },

  async getPageContent(docId: string, page: number): Promise<{ content: string }> {
    const res = await fetchWithAuth(url(`/documents/${docId}/pages/${page}/content`));
    await ensureOk(res, 'Failed to load page content.');
    return res.json();
  },

  async getPageImageUrl(
    docId: string,
    page: number,
  ): Promise<{ url: string | null; proxy: boolean }> {
    const res = await fetchWithAuth(url(`/documents/${docId}/pages/${page}/image-url`));
    await ensureOk(res, 'Failed to load page image URL.');
    return res.json();
  },

  /** Authenticated PNG fetch for local storage (returns blob object URL). Caller must revoke when done. */
  async getPageImageObjectUrl(docId: string, page: number): Promise<string> {
    const res = await fetchWithAuth(url(`/documents/${docId}/pages/${page}/image`));
    await ensureOk(res, 'Failed to load page image.');
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  async updatePage(docId: string, page: number, content: string): Promise<{ pageNumber: number; content: string }> {
    const res = await fetchWithAuth(url(`/documents/${docId}/pages/${page}`), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
    });
    await ensureOk(res, 'Failed to update the page.');
    return res.json();
  },

  async deleteDocument(id: string): Promise<void> {
    const res = await fetchWithAuth(url(`/documents/${id}`), {
      method: 'DELETE',
    });
    await ensureOk(res, 'Failed to delete the document.');
  },

  async uploadText(
    file: File,
    onProgress?: (pct: number) => void,
  ): Promise<KnowledgeDocumentUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    onProgress?.(10);

    const res = await fetchWithAuth(url('/documents/upload/text'), {
      method: 'POST',
      body: formData,
    });
    onProgress?.(90);

    await ensureOk(res, 'Failed to upload the document.');
    onProgress?.(100);
    return res.json();
  },

  async uploadImagePages(
    pages: { pageNumber: number; file: File }[],
    filename: string,
    onProgress?: (pct: number) => void,
  ): Promise<KnowledgeDocumentUploadResponse> {
    const formData = new FormData();
    formData.append('filename', filename);
    formData.append('pageCount', String(pages.length));

    for (const page of pages) {
      const key = `page_${String(page.pageNumber).padStart(3, '0')}`;
      formData.append(key, page.file);
    }
    onProgress?.(10);

    const res = await fetchWithAuth(url('/documents/upload/image'), {
      method: 'POST',
      body: formData,
    });
    onProgress?.(90);

    await ensureOk(res, 'Failed to upload the image pages.');
    onProgress?.(100);
    return res.json();
  },

  async pollStatus(
    taskId: string,
    onProgress?: (pct: number) => void,
  ): Promise<KnowledgeDocumentStatusResponse> {
    const maxAttempts = 60;
    let attempts = 0;

    while (attempts < maxAttempts) {
      await new Promise((r) => setTimeout(r, 1000));
      const res = await fetchWithAuth(url(`/documents/status/${taskId}`));

      if (!res.ok) {
        throw await createHttpError(res, 'Failed to read document indexing status.');
      }

      const status: KnowledgeDocumentStatusResponse = await res.json();
      onProgress?.(Math.min((attempts / maxAttempts) * 100, 100));

      if (status.status === 'completed' || status.status === 'failed') {
        onProgress?.(100);
        return status;
      }

      attempts++;
    }

    // Final attempt after polling loop
    const res = await fetchWithAuth(url(`/documents/status/${taskId}`));
    await ensureOk(res, 'Failed to read document indexing status.');
    onProgress?.(100);
    return res.json();
  },

};