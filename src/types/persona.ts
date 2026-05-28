// === Persona entity ===

export interface PersonaTraits {
  identity?: string;
  expertise?: string[];
  preferences?: string[];
  goals?: string[];
  style?: string;
}

export interface Persona {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  model?: string;
  temperature?: number;
  avatar?: string;
  traits?: PersonaTraits;
  source?: string;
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

// === Persona Document ===

export interface PersonaDocument {
  id: string;
  personaId: string;
  filename: string;
  content: string;
  structure: DocTreeNode[] | null;
  createdAt: string;
}

export interface DocTreeNode {
  title: string;
  anchor: string;
  level: number;
  children: DocTreeNode[];
}

// === UI state types ===

export type PersonaFormStatus = 'idle' | 'saving' | 'error';
