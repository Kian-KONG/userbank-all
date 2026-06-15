import { getApiBaseUrl } from '@/constants';
import { fetchWithAuth } from '@/features/auth/fetch-with-auth';
import { createHttpError } from '@/lib/errors';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest, PersonaListResponse, PersonaNews, DistillPersonaResponse } from '@/types/persona';

import { apiClient } from './api-client';

export const personaClient = {
  async list(): Promise<PersonaListResponse> {
    return { personas: await apiClient.listPersonas() };
  },

  async create(req: CreatePersonaRequest): Promise<Persona> {
    return apiClient.createPersona(req);
  },

  async update(id: string, req: UpdatePersonaRequest): Promise<Persona> {
    return apiClient.updatePersona(id, req);
  },

  async delete(id: string): Promise<void> {
    return apiClient.deletePersona(id);
  },

  async generatePrompt(description: string, existingPrompt?: string): Promise<{ name: string; description: string; systemPrompt: string }> {
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
    const res = await fetchWithAuth(`${baseUrl}/personas/generate-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description, existingPrompt }),
    });
    if (!res.ok) throw await createHttpError(res, 'Failed to generate the persona prompt.');
    return res.json();
  },

  async generateProfile(generatorId: string, input: string): Promise<{ profile: Record<string, unknown> }> {
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
    const res = await fetchWithAuth(`${baseUrl}/personas/generate-profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generatorId, input }),
    });
    if (!res.ok) throw await createHttpError(res, 'Failed to generate the persona profile.');
    return res.json();
  },

  async listGenerators(): Promise<Array<{ id: string; name: string; category: string }>> {
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
    const res = await fetch(`${baseUrl}/personas/generators`);
    if (!res.ok) throw await createHttpError(res, 'Failed to load persona generators.');
    return res.json();
  },

  async uploadAvatar(personaId: string, file: File): Promise<{ avatar: string; url?: string }> {
    const formData = new FormData();
    formData.append('file', file);
    const baseUrl = getApiBaseUrl();
    const res = await fetchWithAuth(`${baseUrl}/personas/${personaId}/avatar`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) throw await createHttpError(res, 'Failed to upload the avatar.');
    return res.json();
  },

  async getNews(personaId: string): Promise<PersonaNews[]> {
    const baseUrl = getApiBaseUrl();
    const res = await fetchWithAuth(`${baseUrl}/personas/${personaId}/news`);
    if (!res.ok) throw await createHttpError(res, 'Failed to load persona news.');
    return res.json();
  },

  async distillFromConversation(input: {
    conversationId: string;
    personaId?: string;
    personaName?: string;
  }): Promise<DistillPersonaResponse> {
    const baseUrl = getApiBaseUrl();
    const res = await fetchWithAuth(`${baseUrl}/personas/distill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw await createHttpError(res, 'Failed to distill persona from conversation.');
    return res.json();
  },
};
