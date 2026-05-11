import type { Persona, CreatePersonaRequest, UpdatePersonaRequest, PersonaListResponse } from '../types/persona';

// In-memory mock store
let nextId = 1;
const personas: Persona[] = [
  {
    id: String(nextId++),
    name: 'Research Assistant',
    description: 'Deep-dive research across academic papers, technical docs, and web sources.',
    systemPrompt: 'You are a meticulous research assistant. Always cite sources.',
    createdAt: Date.now() - 86400000 * 7,
    updatedAt: Date.now() - 86400000 * 3,
  },
  {
    id: String(nextId++),
    name: 'Code Reviewer',
    description: 'Reviews code for bugs, style issues, and performance improvements.',
    systemPrompt: 'You are a senior code reviewer. Be constructive and specific.',
    createdAt: Date.now() - 86400000 * 5,
    updatedAt: Date.now() - 86400000 * 2,
  },
  {
    id: String(nextId++),
    name: 'Creative Writer',
    description: 'Generates creative prose, stories, and content drafts.',
    systemPrompt: 'You are a creative writer with a vivid, engaging style.',
    createdAt: Date.now() - 86400000 * 3,
    updatedAt: Date.now() - 86400000 * 1,
  },
];

function delay(ms = 400): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export const personaClient = {
  async list(): Promise<PersonaListResponse> {
    await delay();
    return { personas: [...personas] };
  },

  async create(req: CreatePersonaRequest): Promise<Persona> {
    await delay(600);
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
    await delay(500);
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
    await delay(400);
    const idx = personas.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error(`Persona ${id} not found`);
    personas.splice(idx, 1);
  },
};
