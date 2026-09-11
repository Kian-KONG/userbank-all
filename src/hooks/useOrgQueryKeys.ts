import { useMemo } from 'react';
import { store } from '@/app/store';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import { createQueryKeys } from '@/lib/query-keys';

/** For non-React callers (chat thunks, imperative cache helpers). */
export function getOrgQueryKeys() {
  return createQueryKeys(store.getState().auth.organizationId);
}

export function useOrgQueryKeys() {
  const organizationId = useAppSelector(selectOrganizationId);

  return useMemo(() => createQueryKeys(organizationId), [organizationId]);
}
