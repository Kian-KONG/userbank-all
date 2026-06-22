// === Knowledge Document types ===

export type KnowledgeSourceType = 'text' | 'image';
export type KnowledgeDocumentStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';

export interface KnowledgeDocument {
  id: string;
  filename: string;
  sourceType: KnowledgeSourceType;
  status: KnowledgeDocumentStatus;
  pageCount?: number;
  size: number;
  groupId: string;
  userId?: string | null;
  errorMsg?: string;
  createdAt: string;
}

export interface KnowledgeDocumentPage {
  pageNumber: number;
  content: string;
  textOssKey: string;
  imageOssKey?: string;
}

export interface KnowledgeDocumentDetail extends KnowledgeDocument {
  pages: KnowledgeDocumentPage[];
}

export interface KnowledgeDocumentUploadResponse {
  taskId: string;
  message: string;
}

export interface KnowledgeDocumentStatusResponse {
  taskId: string;
  status: KnowledgeDocumentStatus;
  filename: string;
  pageCount?: number;
  errorMessage?: string;
}
