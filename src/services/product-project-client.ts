import type { ProductProject, CreateProjectRequest, TestResponse, CsvUploadResponse } from '../types/product-project';

const BASE = import.meta.env.VITE_API_BASE_URL ?? '';

export const productProjectClient = {
  async list(): Promise<ProductProject[]> {
    const res = await fetch(`${BASE}/product/projects`);
    if (!res.ok) throw new Error(`Failed to list projects (${res.status})`);
    return res.json();
  },

  async get(id: string): Promise<ProductProject> {
    const res = await fetch(`${BASE}/product/projects/${id}`);
    if (!res.ok) throw new Error(`Project not found (${res.status})`);
    return res.json();
  },

  async create(input: CreateProjectRequest): Promise<ProductProject> {
    const res = await fetch(`${BASE}/product/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(`Failed to create project (${res.status})`);
    return res.json();
  },

  async update(id: string, input: Partial<CreateProjectRequest>): Promise<ProductProject> {
    const res = await fetch(`${BASE}/product/projects/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(`Failed to update project (${res.status})`);
    return res.json();
  },

  async remove(id: string): Promise<void> {
    const res = await fetch(`${BASE}/product/projects/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error(`Failed to delete project (${res.status})`);
  },

  async test(id: string, personaId?: string): Promise<TestResponse> {
    const res = await fetch(`${BASE}/product/projects/${id}/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaId }),
    });
    if (!res.ok) throw new Error(`Test failed (${res.status})`);
    return res.json();
  },

  async uploadCsv(file: File): Promise<CsvUploadResponse> {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${BASE}/product/csv/upload`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`CSV upload failed (${res.status})`);
    return res.json();
  },
};
