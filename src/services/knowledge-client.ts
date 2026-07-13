import { fetchWithAuth } from '@/features/auth/fetch-with-auth';
import { createHttpError } from '@/lib/errors';
import { effectiveIndexedPages } from '@/lib/knowledge-document';
import type {
  KnowledgeDocument,
  KnowledgeDocumentDetail,
  KnowledgeDocumentUploadResponse,
  KnowledgeDocumentBatchUploadResponse,
  KnowledgeDocumentStatusResponse,
  KnowledgeDocumentRetryResponse,
  KnowledgeAuditEventsResponse,
} from '../types/knowledge';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';
const DEFAULT_POLL_MAX_WAIT_MS = 30 * 60 * 1000;
const POLL_INTERVAL_MS = 1000;
const UPLOAD_RETRIES = 2;
const UPLOAD_RETRY_DELAY_MS = 500;
const RETRYABLE_UPLOAD_STATUS = new Set([408, 429, 500, 502, 503, 504]);

function url(path: string): string {
  return `${BASE_URL}${path}`;
}

async function ensureOk(response: Response, fallbackMessage: string): Promise<void> {
  if (!response.ok) {
    throw await createHttpError(response, fallbackMessage);
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Upload cancelled', 'AbortError');
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function uploadWithAuthRetry(
  path: string,
  formData: FormData,
  signal?: AbortSignal,
): Promise<Response> {
  let lastResponse: Response | null = null;

  for (let attempt = 0; attempt <= UPLOAD_RETRIES; attempt++) {
    throwIfAborted(signal);
    try {
      const response = await fetchWithAuth(url(path), {
        method: 'POST',
        body: formData,
        signal,
      });
      if (response.ok || attempt >= UPLOAD_RETRIES || !RETRYABLE_UPLOAD_STATUS.has(response.status)) {
        return response;
      }
      lastResponse = response;
    } catch (err) {
      if (attempt >= UPLOAD_RETRIES) {
        throw err;
      }
    }
    await sleep(UPLOAD_RETRY_DELAY_MS * (attempt + 1));
  }

  if (lastResponse) {
    return lastResponse;
  }
  throw new Error('Upload request failed after retries.');
}

function indexingProgress(
  status: KnowledgeDocumentStatusResponse,
  elapsedMs: number,
  maxWaitMs: number,
): number {
  const total = status.expectedPageCount ?? status.pageCount;
  const indexed = effectiveIndexedPages(status);
  if (total && indexed > 0 && total > 0) {
    return Math.min(95, (indexed / total) * 100);
  }
  return Math.min(90, (elapsedMs / maxWaitMs) * 90);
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

  async cancelDocument(id: string): Promise<{ taskId: string; status: string; message: string }> {
    const res = await fetchWithAuth(url(`/documents/${id}/cancel`), {
      method: 'POST',
    });
    await ensureOk(res, 'Failed to cancel document indexing.');
    return res.json();
  },

  async retryDocument(id: string): Promise<KnowledgeDocumentRetryResponse> {
    const res = await fetchWithAuth(url(`/documents/${id}/retry`), {
      method: 'POST',
    });
    await ensureOk(res, 'Failed to retry document indexing.');
    return res.json();
  },

  async deleteDocument(id: string): Promise<void> {
    const res = await fetchWithAuth(url(`/documents/${id}`), {
      method: 'DELETE',
    });
    await ensureOk(res, 'Failed to delete the document.');
  },

  async listAuditEvents(params?: {
    limit?: number;
    cursor?: string | null;
  }): Promise<KnowledgeAuditEventsResponse> {
    const search = new URLSearchParams();
    if (params?.limit != null) search.set('limit', String(params.limit));
    if (params?.cursor) search.set('cursor', params.cursor);
    const qs = search.toString();
    const res = await fetchWithAuth(url(`/documents/audit-events${qs ? `?${qs}` : ''}`));
    await ensureOk(res, 'Failed to load knowledge audit history.');
    return res.json();
  },

  async uploadText(
    file: File,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal,
  ): Promise<KnowledgeDocumentUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    onProgress?.(10);
    throwIfAborted(signal);

    const res = await uploadWithAuthRetry('/documents/upload/text', formData, signal);
    onProgress?.(90);
    throwIfAborted(signal);

    await ensureOk(res, 'Failed to upload the document.');
    onProgress?.(100);
    return res.json();
  },

  async uploadDocuments(
    files: File[],
    onProgress?: (pct: number) => void,
    signal?: AbortSignal,
  ): Promise<KnowledgeDocumentBatchUploadResponse> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }
    onProgress?.(10);
    throwIfAborted(signal);

    const res = await uploadWithAuthRetry('/documents/upload/document', formData, signal);
    onProgress?.(90);
    throwIfAborted(signal);

    await ensureOk(res, 'Failed to upload documents.');
    onProgress?.(100);
    return res.json();
  },

  async pollStatus(
    taskId: string,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal,
    options?: { maxWaitMs?: number },
  ): Promise<KnowledgeDocumentStatusResponse> {
    const maxWaitMs = options?.maxWaitMs ?? DEFAULT_POLL_MAX_WAIT_MS;
    const started = Date.now();

    while (Date.now() - started < maxWaitMs) {
      throwIfAborted(signal);
      await sleep(POLL_INTERVAL_MS);
      throwIfAborted(signal);

      const res = await fetchWithAuth(url(`/documents/status/${taskId}`), { signal });
      if (!res.ok) {
        throw await createHttpError(res, 'Failed to read document indexing status.');
      }

      const status: KnowledgeDocumentStatusResponse = await res.json();
      onProgress?.(indexingProgress(status, Date.now() - started, maxWaitMs));

      if (
        status.status === 'completed'
        || status.status === 'failed'
        || status.status === 'cancelled'
        || status.status === 'partial'
      ) {
        onProgress?.(100);
        return status;
      }
    }

    throw new Error('Timed out waiting for document indexing.');
  },

};
