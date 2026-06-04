import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
import { knowledgeClient } from '@/services/knowledge-client';
import type { KnowledgeFile } from '@/types/knowledge';

function updateKnowledgeFiles(
  current: KnowledgeFile[] | undefined,
  updater: (items: KnowledgeFile[]) => KnowledgeFile[],
): KnowledgeFile[] {
  return updater(current ?? []);
}

export function useKnowledgeFilesQuery() {
  return useQuery({
    queryKey: queryKeys.knowledgeFiles,
    queryFn: async () => (await knowledgeClient.list()).files,
  });
}

export function useUploadKnowledgeFileMutation() {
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