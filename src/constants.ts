// ==================== API ====================

export const API_ENDPOINTS = {
  CHAT: '/chat',
} as const;

export function getApiBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL ?? '';
}

// ==================== ROUTES ====================

export const ROUTES = {
  CHAT: '/chat',
  PERSONA: '/persona',
  PRODUCT: '/product',
  KNOWLEDGE: '/knowledge',
} as const;
