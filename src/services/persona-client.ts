import type { Persona, CreatePersonaRequest, UpdatePersonaRequest, PersonaListResponse } from '../types/persona';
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
    const res = await fetch(`${baseUrl}/personas/generate-prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description, existingPrompt }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Generate failed (${res.status}): ${text}`);
    }
    return res.json();
  },

  async generateProfile(generatorId: string, input: string): Promise<{ profile: Record<string, unknown> }> {
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
    const res = await fetch(`${baseUrl}/personas/generate-profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ generatorId, input }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Generate profile failed (${res.status}): ${text}`);
    }
    return res.json();
  },

  async listGenerators(): Promise<Array<{ id: string; name: string; category: string }>> {
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
    const res = await fetch(`${baseUrl}/personas/generators`);
    if (!res.ok) throw new Error(`Failed to list generators (${res.status})`);
    return res.json();
  },
};
