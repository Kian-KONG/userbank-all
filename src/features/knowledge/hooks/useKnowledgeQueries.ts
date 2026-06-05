import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrgQueryKeys } from '@/hooks/useOrgQueryKeys';
import { useAuthStore } from '@/stores/auth';
import { knowledgeClient } from '@/services/knowledge-client';
import type { KnowledgeFile } from '@/types/knowledge';

function updateKnowledgeFiles(
  current: KnowledgeFile[] | undefined,
  updater: (items: KnowledgeFile[]) => KnowledgeFile[],
): KnowledgeFile[] {
  return updater(current ?? []);
}

export function useKnowledgeFilesQuery() {
  const queryKeys = useOrgQueryKeys();
  const organizationId = useAuthStore((state) => state.organizationId);

  return useQuery({
    queryKey: queryKeys.knowledgeFiles,
    queryFn: async () => (await knowledgeClient.list()).files,
    enabled: Boolean(organizationId),
  });
}

export function useUploadKnowledgeFileMutation() {
  const queryKeys = useOrgQueryKeys();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ file, onProgress }: { file: File; onProgress?: (pct: number) => void }) =>
      knowledgeClient.upload(file, onProgress),
    onSuccess: (result) => {
      queryClient.setQueryData<KnowledgeFile[]>(queryKeys.knowledgeFiles, (current) =>
        updateKnowledgeFiles(current, (items) => [result.file, ...items]),
      );
    },
  });
}

export function useDeleteKnowledgeFileMutation() {
  const queryKeys = useOrgQueryKeys();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => knowledgeClient.delete(id),
    onSuccess: (_, id) => {
      queryClient.setQueryData<KnowledgeFile[]>(queryKeys.knowledgeFiles, (current) =>
        updateKnowledgeFiles(current, (items) => items.filter((item) => item.id !== id)),
      );
    },
  });
}