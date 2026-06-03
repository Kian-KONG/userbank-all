// === API request types ===

export interface ChatRequest {
  messages: Message[];
  collection_id?: string;
  conversationId?: string;
  personaId?: string;
  styleId?: string;
  stream?: boolean;
}

export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

// === Conversation types ===

export type InterviewStyleId = 'interview_b2b' | 'interview_b2c';

export interface Conversation {
  id: string;
  title: string;
  lastAssistantMessage?: string;
  personaId: string | null;
  styleId?: InterviewStyleId | string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  citations?: Citation[] | null;
  createdAt: string;
}

// === API response types ===

export interface ChatResponse {
  answer: string;
  citations: Citation[];
  usage: Usage;
  conversationId?: string;
  title?: string;
}

export interface Citation {
  id: string;
  title: string;
  snippet: string;
  chunkIndex?: number;
  url?: string;
}

export interface Usage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

// === UI state types ===

export type ChatStatus = 'idle' | 'sending' | 'streaming' | 'error';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  usage?: Usage;
  timestamp: number;
}
