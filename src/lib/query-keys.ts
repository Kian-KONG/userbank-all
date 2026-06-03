export const queryKeys = {
  personas: ['personas'] as const,
  conversations: ['conversations'] as const,
  conversationMessages: (id: string) => ['conversations', id, 'messages'] as const,
  knowledgeFiles: ['knowledge-files'] as const,
  productProjects: ['product-projects'] as const,
  productProject: (id: string) => ['product-projects', id] as const,
};