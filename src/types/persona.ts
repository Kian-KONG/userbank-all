// === Persona entity ===

export interface Persona {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  model?: string;
  temperature?: number;
  avatar?: string;
  createdAt: number;
  updatedAt: number;
}

// === API request types ===

export interface CreatePersonaRequest {
  name: string;
  description: string;
  systemPrompt: string;
  model?: string;
  temperature?: number;
  avatar?: string;
}

export interface UpdatePersonaRequest {
  name?: string;
  description?: string;
  systemPrompt?: string;
  model?: string;
  temperature?: number;
  avatar?: string;
}

// === API response types ===

export interface PersonaListResponse {
  personas: Persona[];
}

// === UI state types ===

export type PersonaFormStatus = 'idle' | 'saving' | 'error';
