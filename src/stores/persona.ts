import { create } from 'zustand';
import type { Persona, CreatePersonaRequest, UpdatePersonaRequest } from '@/types/persona';
import { personaClient, realPersonaClient } from '@/services/persona-client';
import { getApiBaseUrl } from '@/constants';

const isMock = import.meta.env.VITE_ENABLE_MOCK === 'true' || (import.meta.env.DEV && !getApiBaseUrl());
const client = isMock ? personaClient : realPersonaClient;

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
      const res = await client.list();
      set({ personas: res.personas, loading: false });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : 'Failed to load personas', loading: false });
    }
  },

  createPersona: async (req) => {
    set({ error: null });
    const persona = await client.create(req);
    set((s) => ({ personas: [...s.personas, persona] }));
    return persona;
  },

  updatePersona: async (id, req) => {
    set({ error: null });
    const updated = await client.update(id, req);
    set((s) => ({ personas: s.personas.map((p) => (p.id === id ? updated : p)) }));
    return updated;
  },

  deletePersona: async (id) => {
    set({ error: null });
    await client.delete(id);
    set((s) => ({ personas: s.personas.filter((p) => p.id !== id) }));
  },
}));
