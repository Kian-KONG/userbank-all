// ==================== API ====================

export const API_ENDPOINTS = {
  AUTH_DEV_LOGIN: '/auth/dev/login',
  AUTH_SIGNOUT: '/auth/signout',
  // Chat & Conversations
  CHAT: '/chat',
  CHAT_NATIVE: '/chat/native',
  CONVERSATIONS: '/conversations',
  SHARED: '/shared',
  // Personas
  PERSONAS: '/personas',
  PERSONAS_DISTILL: '/personas/distill',
  PERSONAS_GENERATE: '/personas/generate-prompt',
  PERSONAS_NEWS: '/personas/:id/news',
  SKILLS: '/skills',
  // Documents (Knowledge Base)
  DOCUMENTS: '/documents',
  // Upload endpoints: /documents/upload/text, /documents/upload/document (see knowledge-client.ts)
  DOCUMENTS_STATUS: '/documents/status',
  DOCUMENTS_DIAGNOSTICS: '/documents/diagnostics',
  // Product projects (idea testing)
  PRODUCT_PROJECTS: '/product/projects',
  PRODUCT_CSV_UPLOAD: '/product/csv/upload',
  CONTACT_BMC_UX: '/contact/bmc-ux',
  CONTACT_FEEDBACK: '/contact/feedback',
  MEDIA: '/media',
} as const;

export function getApiBaseUrl(): string {
  return import.meta.env.VITE_API_BASE_URL ?? '';
}

// ==================== ROUTES ====================

export const ROUTES = {
  PERSONA: '/persona',
  PERSONA_POOL: '/persona/pool',
  PERSONA_CHAT: '/persona/chat',
  PERSONA_CHAT_CONV: '/persona/chat/:convId',
  PERSONA_CHAT_HISTORY: '/persona/chat/history',
  PERSONA_MANAGEMENT: '/persona/management',
  PERSONA_MANAGEMENT_NEW: '/persona/management/new',
  PERSONA_MANAGEMENT_BY_ID: '/persona/management/:id',
  KNOWLEDGE: '/knowledge',
  KNOWLEDGE_TEXT: '/knowledge/text',
  KNOWLEDGE_IMAGE: '/knowledge/image',
  KNOWLEDGE_ACTIVITY: '/knowledge/activity',
  KNOWLEDGE_DOCUMENT: '/knowledge/documents/:id',
  IDEA: '/idea',
  IDEA_NEW: '/idea/new',
  SETTINGS: '/settings',
  CHAT_MODEL_LAB: '/persona/chat-lab',
  USER: '/user',
} as const;

// ==================== BRANDING ====================

export const APP_NAME = 'User Bank';
export const APP_LOGO_SRC = '/favicon.svg';
export const APP_USER_AVATAR_SRC = '/user.svg';
export const APP_WATERMARK_SRC = '/UX.svg';
