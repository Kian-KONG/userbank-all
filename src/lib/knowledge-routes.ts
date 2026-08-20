import { ROUTES } from '@/constants';
import type { KnowledgeSourceType } from '@/types/knowledge';

export function knowledgeEntryPath(_sourceType?: KnowledgeSourceType): string {
  return ROUTES.KNOWLEDGE_IMAGE;
}
