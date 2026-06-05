export function createQueryKeys(organizationId: string | null) {
  const org = organizationId ?? 'anonymous';

  return {
    personas: ['personas', org] as const,
    personaNews: (id: string) => ['personas', org, id, 'news'] as const,
    personaDocuments: (id: string) => ['personas', org, id, 'documents'] as const,
    conversations: ['conversations', org] as const,
    conversationMessages: (id: string) => ['conversations', org, id, 'messages'] as const,
    knowledgeFiles: ['knowledge-files', org] as const,
    productProjects: ['product-projects', org] as const,
    productProject: (id: string) => ['product-projects', org, id] as const,
  };
}

/** @deprecated Use createQueryKeys(organizationId) for org-scoped cache partitions. */
export const queryKeys = createQueryKeys(null);
