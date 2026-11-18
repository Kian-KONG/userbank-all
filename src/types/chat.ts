// === API request types ===

export interface ChatRequest {
  messages: Message[];
  conversationId?: string;
  personaId?: string;
  personaIds?: string[];
  styleId?: string;
  model?: string;
  llmApiUrl?: string;
  llmApiKey?: string;
  stream?: boolean;
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

// === Conversation types ===

export type InterviewStyleId = 'interview_b2b' | 'interview_b2c';

export type ConversationMode = 'single' | 'group';

export interface Conversation {
  id: string;
  title: string;
  lastAssistantMessage?: string;
  personaId: string | null;
  personaIds?: string[];
  mode?: ConversationMode;
  styleId?: InterviewStyleId | string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  personaId?: string | null;
  citations?: Citation[] | null;
  evidence?: RagEvidence;
  createdAt: string;
}

// === API response types ===

export interface PersonaChatResult {
  personaId: string;
  answer: string;
  citations: Citation[];
  evidence?: RagEvidence;
  usage: Usage;
}

export interface ChatResponse {
  answer: string;
  citations: Citation[];
  evidence?: RagEvidence;
  usage: Usage;
  conversationId?: string;
  title?: string;
  personaResults?: PersonaChatResult[];
}

export interface Citation {
  id: string;
  title: string;
  snippet: string;
  chunkIndex?: number;
  url?: string;
  score?: number;
  evidence?: RagEvidence;
}

export type RagEvidence = 'grounded' | 'low_evidence' | 'abstain';

export interface Usage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface ToolTrace {
  name: string;
  status: 'running' | 'done' | 'error';
  summary?: string;
  query?: string;
  citations?: Citation[];
}

// === UI state types ===

export type ChatStatus = 'idle' | 'sending' | 'streaming' | 'error';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  personaId?: string;
  citations?: Citation[];
  evidence?: RagEvidence;
  usage?: Usage;
  toolTraces?: ToolTrace[];
  timestamp: number;
}

// === Shared conversation (public share page) ===

export interface SharedConversationMessage {
  role: string;
  content: string;
  createdAt: string;
}

export interface SharedConversation {
  title: string;
  personaName?: string;
  messages: SharedConversationMessage[];
  createdAt: string;
}
