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
  collection_id?: string;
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
