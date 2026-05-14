export interface TextContent {
  type: 'text';
  text: string;
}

export interface ImageUrlContent {
  type: 'image_url';
  image_url: { url: string; detail?: 'low' | 'high' | 'auto' };
}

export type MessageContent = string | (TextContent | ImageUrlContent)[];

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: MessageContent;
}

export interface LLMStreamResult {
  stream: ReadableStream<string>;
  abort: () => void;
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number } | null;
}
