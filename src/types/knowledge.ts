// === Knowledge file entity ===

export type KnowledgeFileSource = 'seed' | 'upload';

export interface KnowledgeFile {
  id: string;
  name: string;
  size: number;
  type: string;
  url: string;
  status: KnowledgeFileStatus;
  source?: KnowledgeFileSource;
  uploadedAt: number;
  summary?: string;
}

export type KnowledgeFileStatus = 'uploading' | 'processing' | 'ready' | 'error';

export interface DocumentChunk {
  index: number;
  content: string;
}

export interface PaginatedChunks {
  chunks: DocumentChunk[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// === API request types ===

export interface UploadKnowledgeRequest {
  file: File;
}

// === API response types ===

export interface KnowledgeListResponse {
  files: KnowledgeFile[];
  total: number;
}

export interface KnowledgeUploadResponse {
  file: KnowledgeFile;
}

// === UI state types ===

export type KnowledgeStatus = 'idle' | 'uploading' | 'loading' | 'error';

// === Knowledge V2 / Document types ===

export type KnowledgeSourceType = 'text' | 'image';
export type KnowledgeDocumentStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface KnowledgeDocument {
  id: string;
  filename: string;
  sourceType: KnowledgeSourceType;
  status: KnowledgeDocumentStatus;
  pageCount?: number;
  size: number;
  groupId: string;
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
