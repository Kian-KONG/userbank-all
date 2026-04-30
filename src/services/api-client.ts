import type { ChatRequest, ChatResponse } from '../types/chat';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api';

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async chat(body: ChatRequest): Promise<ChatResponse> {
    const res = await fetch(`${this.baseUrl}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Chat request failed (${res.status}): ${text}`);
    }

    return res.json();
  }
}

export const apiClient = new ApiClient(BASE_URL);
