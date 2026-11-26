import { api } from '@/app/api';
import { wrapMutation, wrapQuery } from '@/app/query-compat';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';

export function useProductProjectsQuery() {
  const organizationId = useAppSelector(selectOrganizationId) ?? 'anonymous';
  return wrapQuery(api.useListProductProjectsQuery(organizationId));
}

export function useProductProjectQuery(id: string | undefined) {
  const organizationId = useAppSelector(selectOrganizationId) ?? 'anonymous';
  return wrapQuery(api.useGetProductProjectQuery(
    { orgId: organizationId, id: id ?? '' },
    { skip: !id },
  ));
}

export function useCreateProductProjectMutation() {
  const [trigger, result] = api.useCreateProductProjectMutation();
  return wrapMutation(trigger, result);
}

export function useUpdateProductProjectMutation() {
  const [trigger, result] = api.useUpdateProductProjectMutation();
  return wrapMutation(trigger, result);
}

export function useDeleteProductProjectMutation() {
  const [trigger, result] = api.useDeleteProductProjectMutation();
  return wrapMutation(trigger, result);
}

export function useRunProductProjectTestMutation() {
  const [trigger, result] = api.useRunProductProjectTestMutation();
  return wrapMutation(trigger, result);
}

export function useUploadProductCsvMutation() {
  const [trigger, result] = api.useUploadProductCsvMutation();
  return wrapMutation(trigger, result);
}
