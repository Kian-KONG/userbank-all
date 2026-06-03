import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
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

function syncProjectCache(queryClient: ReturnType<typeof useQueryClient>, project: ProductProject) {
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

export function useProductProjectsQuery() {
  return useQuery({
    queryKey: queryKeys.productProjects,
    queryFn: () => productProjectClient.list(),
  });
}

export function useProductProjectQuery(id: string | undefined) {
  return useQuery({
    queryKey: id ? queryKeys.productProject(id) : ['product-projects', 'missing'],
    queryFn: () => productProjectClient.get(id as string),
    enabled: Boolean(id),
  });
}

export function useCreateProductProjectMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateProjectRequest) => productProjectClient.create(input),
    onSuccess: (project) => {
      syncProjectCache(queryClient, project);
    },
  });
}

export function useUpdateProductProjectMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<CreateProjectRequest> }) =>
      productProjectClient.update(id, input),
    onSuccess: (project) => {
      syncProjectCache(queryClient, project);
    },
  });
}

export function useDeleteProductProjectMutation() {
  const queryClient = useQueryClient();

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

  return useMutation({
    mutationFn: ({ id, personaId }: { id: string; personaId?: string }) =>
      productProjectClient.test(id, personaId),
    onSuccess: (result, variables) => {
      const current = queryClient.getQueryData<ProductProject>(queryKeys.productProject(variables.id));
      if (!current) return;

      syncProjectCache(queryClient, {
        ...current,
        evaluation: result.evaluation,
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