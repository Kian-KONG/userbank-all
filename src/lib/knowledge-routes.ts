import { ROUTES } from '@/constants';
import type { KnowledgeSourceType } from '@/types/knowledge';

export function knowledgeEntryPath(sourceType: KnowledgeSourceType): string {
  return sourceType === 'image' ? ROUTES.KNOWLEDGE_IMAGE : ROUTES.KNOWLEDGE_TEXT;
}
