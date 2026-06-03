import { useMutation, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
import { personaClient } from '@/services/persona-client';
import type { Persona } from '@/types/persona';

function updatePersonas(
  current: Persona[] | undefined,
  updater: (items: Persona[]) => Persona[],
): Persona[] {
  return updater(current ?? []);
}

export function useGeneratePersonaPromptMutation() {
  return useMutation({
    mutationFn: ({ description, existingPrompt }: { description: string; existingPrompt?: string }) =>
      personaClient.generatePrompt(description, existingPrompt),
  });
}

export function useUploadPersonaAvatarMutation(personaId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File) => personaClient.uploadAvatar(personaId, file),
    onSuccess: (result) => {
      queryClient.setQueryData<Persona[]>(queryKeys.personas, (current) =>
        updatePersonas(current, (items) =>
          items.map((item) => (item.id === personaId ? { ...item, avatar: result.avatar } : item)),
        ),
      );
    },
  });
}