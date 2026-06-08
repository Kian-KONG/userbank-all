import { useMemo } from 'react';
import { createQueryKeys } from '@/lib/query-keys';
import { useAuthStore } from '@/stores/auth';

/** For non-React callers (zustand stores, imperative cache helpers). */
export function getOrgQueryKeys() {
  return createQueryKeys(useAuthStore.getState().organizationId);
}

export function useOrgQueryKeys() {
  const organizationId = useAuthStore((state) => state.organizationId);

  return useMemo(() => createQueryKeys(organizationId), [organizationId]);
}
