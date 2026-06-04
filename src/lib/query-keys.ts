export const queryKeys = {
  personas: ['personas'] as const,
  personaNews: (id: string) => ['personas', id, 'news'] as const,
  personaDocuments: (id: string) => ['personas', id, 'documents'] as const,
  conversations: ['conversations'] as const,
  conversationMessages: (id: string) => ['conversations', id, 'messages'] as const,
  knowledgeFiles: ['knowledge-files'] as const,
  productProjects: ['product-projects'] as const,
  productProject: (id: string) => ['product-projects', id] as const,
};