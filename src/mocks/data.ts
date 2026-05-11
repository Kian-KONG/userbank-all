import type { Persona } from '@/types/persona';

// ==================== MOCK DELAYS ====================

export const MOCK_DELAYS = {
  SHORT: 300,
  DEFAULT: 400,
  MEDIUM: 500,
  LONG: 600,
  UPLOAD: 800,
  CHAT: 1200,
  PROGRESS_STEP: 200,
  PROCESSING: 600,
} as const;

// ==================== SEED DATA ====================

export const SEED_PERSONAS: Omit<Persona, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    name: 'Research Assistant',
    description: 'Deep-dive research across academic papers, technical docs, and web sources.',
    systemPrompt: 'You are a meticulous research assistant. Always cite sources.',
  },
  {
    name: 'Code Reviewer',
    description: 'Reviews code for bugs, style issues, and performance improvements.',
    systemPrompt: 'You are a senior code reviewer. Be constructive and specific.',
  },
  {
    name: 'Creative Writer',
    description: 'Generates creative prose, stories, and content drafts.',
    systemPrompt: 'You are a creative writer with a vivid, engaging style.',
  },
];
