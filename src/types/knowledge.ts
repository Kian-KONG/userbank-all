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
  skipped?: boolean;
  reason?: 'completed' | 'in_progress';
}

export interface KnowledgeDocumentBatchUploadTask {
  taskId: string;
  filename: string;
  message: string;
}

export interface KnowledgeDocumentBatchUploadRejected {
  filename: string;
  error: string;
}

export interface KnowledgeDocumentBatchUploadSkipped {
  filename: string;
  taskId: string;
  reason: 'completed' | 'in_progress';
  message: string;
}

export interface KnowledgeDocumentBatchUploadResponse {
  tasks: KnowledgeDocumentBatchUploadTask[];
  rejected: KnowledgeDocumentBatchUploadRejected[];
  skipped: KnowledgeDocumentBatchUploadSkipped[];
}

export interface KnowledgeDocumentStatusResponse {
  taskId: string;
  status: KnowledgeDocumentStatus;
  filename: string;
  pageCount?: number;
  expectedPageCount?: number;
  indexedDescPages?: number;
  indexedChunkPages?: number;
  errorMessage?: string;
}

export interface KnowledgeDocumentRetryResponse {
  taskId: string;
  status: KnowledgeDocumentStatus;
  pageCount: number;
  indexedDescPages: number;
  indexedChunkPages: number;
  message: string;
}

export type KnowledgeAuditAction =
  | 'upload'
  | 'upload_skipped'
  | 'delete'
  | 'cancel'
  | 'retry'
  | 'page_update';

export interface KnowledgeAuditEvent {
  id: string;
  groupId: string;
  actorUserId: string;
  documentId: string | null;
  action: KnowledgeAuditAction;
  filename: string | null;
  sourceType: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface KnowledgeAuditEventsResponse {
  events: KnowledgeAuditEvent[];
}
