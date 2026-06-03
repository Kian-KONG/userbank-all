import { create } from 'zustand';
import { getErrorMessage, normalizeError } from '@/lib/errors';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest } from '@/types/persona';
import { personaClient } from '@/services/persona-client';

interface PersonaState {
  personas: Persona[];
  loading: boolean;
  error: string | null;
  fetchPersonas: () => Promise<void>;
  createPersona: (req: CreatePersonaRequest) => Promise<Persona>;
  updatePersona: (id: string, req: UpdatePersonaRequest) => Promise<Persona>;
  deletePersona: (id: string) => Promise<void>;
}

export const usePersonaStore = create<PersonaState>((set) => ({
  personas: [],
  loading: false,
  error: null,

  fetchPersonas: async () => {
    set({ loading: true, error: null });
    try {
      const res = await personaClient.list();
      set({ personas: res.personas, loading: false });
    } catch (e) {
      set({ error: getErrorMessage(e, 'Failed to load personas.'), loading: false });
    }
  },

  createPersona: async (req) => {
    set({ error: null });
    try {
      const persona = await personaClient.create(req);
      set((s) => ({ personas: [...s.personas, persona] }));
      return persona;
    } catch (e) {
      const error = normalizeError(e, 'Failed to create the persona.');
      set({ error: error.message });
      throw error;
    }
  },

  updatePersona: async (id, req) => {
    set({ error: null });
    try {
      const updated = await personaClient.update(id, req);
      set((s) => ({ personas: s.personas.map((p) => (p.id === id ? updated : p)) }));
      return updated;
    } catch (e) {
      const error = normalizeError(e, 'Failed to update the persona.');
      set({ error: error.message });
      throw error;
    }
  },

  deletePersona: async (id) => {
    set({ error: null });
    try {
      await personaClient.delete(id);
      set((s) => ({ personas: s.personas.filter((p) => p.id !== id) }));
    } catch (e) {
      const error = normalizeError(e, 'Failed to delete the persona.');
      set({ error: error.message });
      throw error;
    }
  },
}));
