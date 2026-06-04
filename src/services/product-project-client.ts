import type { ProductProject, CreateProjectRequest, TestResponse, CsvUploadResponse } from '../types/product-project';
import { getAuthToken } from '../stores/auth';
import { createHttpError } from '@/lib/errors';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '';

function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function authFetch(url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: { ...((init?.headers as Record<string, string>) ?? {}), ...authHeaders() },
  });
}

export const productProjectClient = {
  async list(): Promise<ProductProject[]> {
    const res = await authFetch(`${BASE}/product/projects`);
    if (!res.ok) throw await createHttpError(res, 'Failed to load projects.');
    return res.json();
  },

  async get(id: string): Promise<ProductProject> {
    const res = await authFetch(`${BASE}/product/projects/${id}`);
    if (!res.ok) throw await createHttpError(res, 'Failed to load the project.');
    return res.json();
  },

  async create(input: CreateProjectRequest): Promise<ProductProject> {
    const res = await authFetch(`${BASE}/product/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw await createHttpError(res, 'Failed to create the project.');
    return res.json();
  },

  async update(id: string, input: Partial<CreateProjectRequest>): Promise<ProductProject> {
    const res = await authFetch(`${BASE}/product/projects/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw await createHttpError(res, 'Failed to update the project.');
    return res.json();
  },

  async remove(id: string): Promise<void> {
    const res = await authFetch(`${BASE}/product/projects/${id}`, { method: 'DELETE' });
    if (!res.ok) throw await createHttpError(res, 'Failed to delete the project.');
  },

  async test(id: string, personaId?: string): Promise<TestResponse> {
    const res = await authFetch(`${BASE}/product/projects/${id}/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaId }),
    });
    if (!res.ok) throw await createHttpError(res, 'Failed to run the project test.');
    return res.json();
  },

  async uploadCsv(file: File): Promise<CsvUploadResponse> {
    const form = new FormData();
    form.append('file', file);
    const res = await authFetch(`${BASE}/product/csv/upload`, { method: 'POST', body: form });
    if (!res.ok) throw await createHttpError(res, 'Failed to upload the CSV file.');
    return res.json();
  },
};
