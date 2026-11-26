// === Knowledge Document types ===

export type KnowledgeSourceType = 'text' | 'image';
export type KnowledgeDocumentStatus = 'pending' | 'processing' | 'partial' | 'completed' | 'failed' | 'cancelled';

export interface KnowledgeDocument {
  id: string;
  filename: string;
  sourceType: KnowledgeSourceType;
  status: KnowledgeDocumentStatus;
  pageCount?: number;
  expectedPageCount?: number;
  indexedDescPages?: number;
  indexedChunkPages?: number;
  size: number;
  groupId: string;
  userId?: string | null;
  contentHash?: string | null;
  errorMsg?: string;
  createdAt: string;
}
