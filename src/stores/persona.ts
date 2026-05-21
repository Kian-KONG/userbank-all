import { create } from 'zustand';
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
      set({ error: e instanceof Error ? e.message : 'Failed to load personas', loading: false });
    }
  },

  createPersona: async (req) => {
    set({ error: null });
    const persona = await personaClient.create(req);
    set((s) => ({ personas: [...s.personas, persona] }));
    return persona;
  },

  updatePersona: async (id, req) => {
    set({ error: null });
    const updated = await personaClient.update(id, req);
    set((s) => ({ personas: s.personas.map((p) => (p.id === id ? updated : p)) }));
    return updated;
  },

  deletePersona: async (id) => {
    set({ error: null });
    await personaClient.delete(id);
    set((s) => ({ personas: s.personas.filter((p) => p.id !== id) }));
  },
}));
