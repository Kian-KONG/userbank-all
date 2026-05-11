// === Media attachment types ===

export type MediaType = 'image' | 'video';

export interface MediaAttachment {
  id: string;
  type: MediaType;
  file: File;
  previewUrl: string;
  name: string;
  size: number;
}

// === API message types ===

export interface ProductMessage {
  role: 'user' | 'assistant';
  content: string;
  mediaUrls?: string[];
}

// === API request types ===

export interface ProductChatRequest {
  messages: ProductMessage[];
  collection_id?: string;
  media_ids?: string[];
}

// === API response types ===

export interface ProductChatResponse {
  answer: string;
  citations: ProductCitation[];
  usage: ProductUsage;
}

export interface ProductCitation {
  id: string;
  title: string;
  url: string;
  snippet: string;
}

export interface ProductUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

// === Upload response ===

export interface MediaUploadResponse {
  id: string;
  url: string;
  type: MediaType;
  name: string;
}

// === UI state types ===

export type ProductChatStatus = 'idle' | 'uploading' | 'sending' | 'streaming' | 'error';

export interface ProductChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mediaAttachments?: MediaAttachment[];
  citations?: ProductCitation[];
  usage?: ProductUsage;
  timestamp: number;
}
