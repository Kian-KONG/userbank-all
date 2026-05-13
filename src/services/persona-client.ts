import type { Persona, CreatePersonaRequest, UpdatePersonaRequest, PersonaListResponse } from '../types/persona';
import { SEED_PERSONAS, MOCK_DELAYS } from '@/mocks/data';
import { apiClient } from './api-client';

// ─── Mock client (in-memory) ────────────────────────────────────────

let nextId = 1;
const DAY = 86400000;

const personas: Persona[] = SEED_PERSONAS.map((seed, i) => ({
  ...seed,
  id: String(nextId++),
  createdAt: Date.now() - DAY * (7 - i * 2),
  updatedAt: Date.now() - DAY * (3 - i),
}));

function delay(ms: number = MOCK_DELAYS.DEFAULT): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export const personaClient = {
  async list(): Promise<PersonaListResponse> {
    await delay();
    return { personas: [...personas] };
  },

  async create(req: CreatePersonaRequest): Promise<Persona> {
    await delay(MOCK_DELAYS.LONG);
    const now = Date.now();
    const persona: Persona = {
      id: String(nextId++),
      name: req.name,
      description: req.description,
      systemPrompt: req.systemPrompt,
      avatar: req.avatar,
      createdAt: now,
      updatedAt: now,
    };
    personas.push(persona);
    return persona;
  },

  async update(id: string, req: UpdatePersonaRequest): Promise<Persona> {
    await delay(MOCK_DELAYS.MEDIUM);
    const idx = personas.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error(`Persona ${id} not found`);
    personas[idx] = {
      ...personas[idx],
      ...(req.name !== undefined && { name: req.name }),
      ...(req.description !== undefined && { description: req.description }),
      ...(req.systemPrompt !== undefined && { systemPrompt: req.systemPrompt }),
      ...(req.avatar !== undefined && { avatar: req.avatar }),
      updatedAt: Date.now(),
    };
    return personas[idx];
  },

  async delete(id: string): Promise<void> {
    await delay(MOCK_DELAYS.DEFAULT);
    const idx = personas.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error(`Persona ${id} not found`);
    personas.splice(idx, 1);
  },
};

// ─── Real API client ────────────────────────────────────────────────

export const realPersonaClient = {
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
