import { api } from '@/app/api';
import { wrapMutation, wrapQuery } from '@/app/query-compat';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';

export function usePersonasQuery() {
  const organizationId = useAppSelector(selectOrganizationId);
  return wrapQuery(api.useListPersonasQuery(organizationId ?? '', { skip: !organizationId }));
}

export function useCreatePersonaMutation() {
  const [trigger, result] = api.useCreatePersonaMutation();
  return wrapMutation(trigger, result);
}

export function useUpdatePersonaMutation() {
  const [trigger, result] = api.useUpdatePersonaMutation();
  return wrapMutation(trigger, result);
}

export function useDeletePersonaMutation() {
  const [trigger, result] = api.useDeletePersonaMutation();
  return wrapMutation(trigger, result);
}
