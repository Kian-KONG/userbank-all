// === Persona entity ===

export interface PersonaTraits {
  identity?: string;
  segment?: 'B2C' | 'B2B';
  category?: string;
  lastConversationTime?: string;
  conversationCount?: number;
  age?: number;
  gender?: 'male' | 'female';
  location?: string;
  expertise?: string[];
  preferences?: string[];
  goals?: string[];
  style?: string;
}

export interface PersonaContext {
  newsQuery?: string;
  aliases?: string[];
  topics?: string[];
  locale?: string;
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
  context?: PersonaContext;
  newsEnabled?: boolean;
  source?: string;
  createdAt: number;
  updatedAt: number;
}

export function isOrgPersona(persona: Pick<Persona, 'source'>): boolean {
  return persona.source === 'seed';
}

// === API request types ===

export interface CreatePersonaRequest {
  name: string;
  description: string;
  systemPrompt: string;
  model?: string;
  temperature?: number;
  avatar?: string;
  context?: PersonaContext;
  newsEnabled?: boolean;
}

export interface UpdatePersonaRequest {
  name?: string;
  description?: string;
  systemPrompt?: string;
  model?: string;
  temperature?: number;
  avatar?: string;
  context?: PersonaContext;
  newsEnabled?: boolean;
}

// === API response types ===

export interface PersonaListResponse {
  personas: Persona[];
}

// === Persona Document ===

export type PersonaDocumentSource = 'seed' | 'upload';

export interface PersonaDocument {
  id: string;
  personaId: string;
  filename: string;
  content: string;
  structure: DocTreeNode[] | null;
  source?: PersonaDocumentSource;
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

// === Persona News ===

export interface PersonaNews {
  id: string;
  personaId: string;
  title: string;
  url: string;
  snippet: string;
  source: string;
  provider?: string;
  publishedAt: string | null;
  createdAt: string;
}

export interface DistillPersonaResponse {
  personaId: string;
  personaName: string;
  extracted: {
    identity: string;
    expertise: string[];
    preferences: string[];
    goals: string[];
    style: string;
  };
  systemPrompt: string;
  messageCount: number;
}
