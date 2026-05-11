import type { ChatRequest, ChatResponse } from '../types/chat';
import { API_ENDPOINTS, getApiBaseUrl } from '@/constants';

const BASE_URL = getApiBaseUrl();

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async chat(body: ChatRequest): Promise<ChatResponse> {
    const res = await fetch(`${this.baseUrl}${API_ENDPOINTS.CHAT}`, {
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
