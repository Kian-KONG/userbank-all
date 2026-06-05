import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrgQueryKeys } from '@/hooks/useOrgQueryKeys';
import { apiClient } from '@/services/api-client';
import type { PersonaDocument } from '@/types/persona';

function updatePersonaDocuments(
  current: PersonaDocument[] | undefined,
  updater: (items: PersonaDocument[]) => PersonaDocument[],
): PersonaDocument[] {
  return updater(current ?? []);
}

export function usePersonaDocumentsQuery(personaId: string | undefined) {
  const queryKeys = useOrgQueryKeys();

  return useQuery({
    queryKey: personaId ? queryKeys.personaDocuments(personaId) : ['personas', 'missing', 'documents'],
    queryFn: () => apiClient.listPersonaDocuments(personaId as string),
    enabled: Boolean(personaId),
  });
}

export function useUploadPersonaDocumentMutation(personaId: string) {
  const queryKeys = useOrgQueryKeys();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ file, onProgress }: { file: File; onProgress?: (pct: number) => void }) =>
      apiClient.uploadPersonaDocument(personaId, file, onProgress),
    onSuccess: (document) => {
      queryClient.setQueryData<PersonaDocument[]>(queryKeys.personaDocuments(personaId), (current) =>
        updatePersonaDocuments(current, (items) => [...items, document]),
      );
    },
  });
}

export function useDeletePersonaDocumentMutation(personaId: string) {
  const queryKeys = useOrgQueryKeys();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (docId: string) => apiClient.deletePersonaDocument(personaId, docId),
    onSuccess: (_, docId) => {
      queryClient.setQueryData<PersonaDocument[]>(queryKeys.personaDocuments(personaId), (current) =>
        updatePersonaDocuments(current, (items) => items.filter((item) => item.id !== docId)),
      );
    },
  });
}