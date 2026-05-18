// ==================== API ====================

export const API_ENDPOINTS = {
  // Chat & Conversations
  CHAT: '/chat',
  CHAT_NATIVE: '/chat/native',
  CONVERSATIONS: '/conversations',
  // Personas
  PERSONAS: '/personas',
  PERSONAS_DISTILL: '/personas/distill',
  SKILLS: '/skills',
  // Documents (Knowledge Base)
  DOCUMENTS: '/documents',
  DOCUMENTS_UPLOAD: '/documents/upload',
  DOCUMENTS_STATUS: '/documents/status',
  DOCUMENTS_DIAGNOSTICS: '/documents/diagnostics',
  // Product
  PRODUCT_CHAT: '/product/chat',
  PRODUCT_MEDIA_UPLOAD: '/product/media/upload',
  MEDIA: '/media',
} as const;

export function getApiBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL ?? '';
}

// ==================== ROUTES ====================

export const ROUTES = {
  CHAT: '/chat',
  PERSONA: '/persona',
  PERSONA_NEW: '/persona/new',
  PERSONA_EDIT: '/persona/:id',
  PRODUCT: '/product',
  KNOWLEDGE: '/knowledge',
} as const;
