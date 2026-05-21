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
};
