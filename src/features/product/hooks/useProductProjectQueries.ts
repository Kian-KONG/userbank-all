import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useOrgQueryKeys } from '@/hooks/useOrgQueryKeys';
import { productProjectClient } from '@/services/product-project-client';
import type {
  CreateProjectRequest,
  CsvUploadResponse,
  ProductProject,
} from '@/types/product-project';

function updateProjects(
  current: ProductProject[] | undefined,
  updater: (items: ProductProject[]) => ProductProject[],
): ProductProject[] {
  return updater(current ?? []);
}

export function useProductProjectsQuery() {
  const queryKeys = useOrgQueryKeys();

  return useQuery({
    queryKey: queryKeys.productProjects,
    queryFn: () => productProjectClient.list(),
  });
}

export function useProductProjectQuery(id: string | undefined) {
  const queryKeys = useOrgQueryKeys();

  return useQuery({
    queryKey: id ? queryKeys.productProject(id) : ['product-projects', 'missing'],
    queryFn: () => productProjectClient.get(id as string),
    enabled: Boolean(id),
  });
}

export function useCreateProductProjectMutation() {
  const queryClient = useQueryClient();
  const queryKeys = useOrgQueryKeys();

  return useMutation({
    mutationFn: (input: CreateProjectRequest) => productProjectClient.create(input),
    onSuccess: (project) => {
      syncProjectCache(queryClient, queryKeys, project);
    },
  });
}

export function useUpdateProductProjectMutation() {
  const queryClient = useQueryClient();
  const queryKeys = useOrgQueryKeys();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<CreateProjectRequest> }) =>
      productProjectClient.update(id, input),
    onSuccess: (project) => {
      syncProjectCache(queryClient, queryKeys, project);
    },
  });
}

export function useDeleteProductProjectMutation() {
  const queryClient = useQueryClient();
  const queryKeys = useOrgQueryKeys();

  return useMutation({
    mutationFn: (id: string) => productProjectClient.remove(id),
    onSuccess: (_, id) => {
      queryClient.setQueryData<ProductProject[]>(queryKeys.productProjects, (current) =>
        updateProjects(current, (items) => items.filter((item) => item.id !== id)),
      );
      queryClient.removeQueries({ queryKey: queryKeys.productProject(id) });
    },
  });
}

export function useRunProductProjectTestMutation() {
  const queryClient = useQueryClient();
  const queryKeys = useOrgQueryKeys();

  return useMutation({
    mutationFn: ({ id, personaIds }: { id: string; personaIds?: string[] }) =>
      productProjectClient.test(id, personaIds),
    onSuccess: (result, variables) => {
      const current = queryClient.getQueryData<ProductProject>(queryKeys.productProject(variables.id));
      if (!current) return;

      syncProjectCache(queryClient, queryKeys, {
        ...current,
        personaIds: variables.personaIds ?? current.personaIds,
        evaluation: result.evaluation,
        evaluations: result.evaluations ?? null,
        status: 'tested',
      });
    },
  });
}

export function useUploadProductCsvMutation() {
  return useMutation<CsvUploadResponse, Error, File>({
    mutationFn: (file) => productProjectClient.uploadCsv(file),
  });
}

function syncProjectCache(
  queryClient: ReturnType<typeof useQueryClient>,
  queryKeys: ReturnType<typeof useOrgQueryKeys>,
  project: ProductProject,
) {
  queryClient.setQueryData<ProductProject>(queryKeys.productProject(project.id), project);
  queryClient.setQueryData<ProductProject[]>(queryKeys.productProjects, (current) =>
    updateProjects(current, (items) => {
      const exists = items.some((item) => item.id === project.id);
      return exists
        ? items.map((item) => (item.id === project.id ? project : item))
        : [...items, project];
    }),
  );
}
