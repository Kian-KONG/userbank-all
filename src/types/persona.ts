import type { MarketCode } from '@/lib/markets';

// === Persona entity ===

export interface PersonaTraits {
  // Classification
  segment?: 'B2C' | 'B2B';
  category?: string;
  lastConversationTime?: string;
  conversationCount?: number;
  detailProfile?: string;

  // Common fields (B2C and B2B)
  gender?: 'male' | 'female' | 'unisex';
  age?: number;
  location?: string;
  /** HVAC / interview markets this persona covers (ISO-like codes, not nationality). */
  markets?: MarketCode[];
  /** Marital status and children */
  familyInfo?: string;
  /** 3-4 sentence description of core personality traits */
  personality?: string;
  /** Myers-Briggs type, e.g. "ENTJ" */
  mbti?: string;

  // B2C-specific fields
  /** 1-2 leisure activities */
  hobby?: string;
  /** Job title and industry */
  profession?: string;
  /** Shopping preferences and decision-making style */
  consumptionBehavior?: string;
  /** How they interact with products/services */
  usageBehavior?: string;
  /** 2-3 core motivations or desires */
  needs?: string;
  /** 2-3 key challenges or frustrations */
  problems?: string;

  // B2B-specific fields
  companyName?: string;
  /** Primary business vertical */
  industrySector?: string;
  /** Revenue center or product line */
  businessUnit?: string;
  /** Functional team or operational branch */
  department?: string;
  jobTitle?: string;
  /** Management philosophy and team leadership approach */
  leadershipStyle?: string;
  /** Key internal and external partners */
  strategicPartnerships?: string;
  /** High-level strategic goals with measurable outcomes (KRAs) */
  strategicPriorities?: string;
  /** Business pain points and needs */
  painPoints?: string;
  /** Low-dimensional tendencies that tie answers together (not an answer key). */
  latentAxes?: Record<string, string>;
  /** Locale-pure display copy. English stays on `description` / `category`; other locales go here. */
  localized?: Record<string, { name?: string; description?: string; category?: string }>;

  // Legacy/general fields
  identity?: string;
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
  userId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export function isOrgPersona(persona: Pick<Persona, 'source'>): boolean {
  return persona.source === 'seed';
}

export function isUserOwnedPersona(
  persona: Pick<Persona, 'source' | 'userId'>,
  currentUserSub: string | null | undefined,
): boolean {
  return persona.source !== 'seed' && Boolean(currentUserSub && persona.userId === currentUserSub);
}

// === API request types ===

export interface CreatePersonaRequest {
  name: string;
  description: string;
  systemPrompt: string;
  model?: string;
  temperature?: number;
  avatar?: string;
  traits?: PersonaTraits;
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
  traits?: PersonaTraits;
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
