import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
import { personaClient } from '@/services/persona-client';
import type { CreatePersonaRequest, Persona, UpdatePersonaRequest } from '@/types/persona';

function updatePersonaList(
  current: Persona[] | undefined,
  updater: (items: Persona[]) => Persona[],
): Persona[] {
  return updater(current ?? []);
}

export function usePersonasQuery() {
  return useQuery({
    queryKey: queryKeys.personas,
    queryFn: async () => (await personaClient.list()).personas,
  });
}

export function useCreatePersonaMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: CreatePersonaRequest) => personaClient.create(request),
    onSuccess: (persona) => {
      queryClient.setQueryData<Persona[]>(queryKeys.personas, (current) =>
        updatePersonaList(current, (items) => [...items, persona]),
      );
    },
  });
}

export function useUpdatePersonaMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, request }: { id: string; request: UpdatePersonaRequest }) =>
      personaClient.update(id, request),
    onSuccess: (persona) => {
      queryClient.setQueryData<Persona[]>(queryKeys.personas, (current) =>
        updatePersonaList(current, (items) =>
          items.map((item) => (item.id === persona.id ? persona : item)),
        ),
      );
    },
  });
}

export function useDeletePersonaMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => personaClient.delete(id),
    onSuccess: (_, id) => {
      queryClient.setQueryData<Persona[]>(queryKeys.personas, (current) =>
        updatePersonaList(current, (items) => items.filter((item) => item.id !== id)),
      );
    },
  });
}