// ==================== API ====================

export const API_ENDPOINTS = {
  AUTH_SIGNOUT: '/auth/signout',
  // Chat & Conversations
  CHAT: '/chat',
  CHAT_NATIVE: '/chat/native',
  CONVERSATIONS: '/conversations',
  SHARED: '/shared',
  // Personas
  PERSONAS: '/personas',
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
  PERSONA_CHAT: '/persona/chat',
  PERSONA_MANAGEMENT_NEW: '/persona/management/new',
  KNOWLEDGE: '/knowledge',
  IDEA: '/idea',
  IDEA_NEW: '/idea/new',
  SETTINGS: '/settings',
  SETTINGS_CHAT_MODEL: '/settings/chat-model',
  CHAT_MODEL_LAB: '/persona/chat-lab',
  USER: '/user',
  RESET_PASSWORD: '/reset-password',
} as const;

// ==================== BRANDING ====================

export const APP_NAME = 'User Bank';
export const APP_LOGO_SRC = '/favicon.svg';
export const APP_USER_AVATAR_SRC = '/user.svg';
export const APP_WATERMARK_SRC = '/UX.svg';
