import { useMemo } from 'react';
import { createQueryKeys } from '@/lib/query-keys';
import { useAuthStore } from '@/stores/auth';

export function useOrgQueryKeys() {
  const organizationId = useAuthStore((state) => state.organizationId);

  return useMemo(() => createQueryKeys(organizationId), [organizationId]);
}
