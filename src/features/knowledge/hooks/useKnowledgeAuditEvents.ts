import { api } from '@/app/api';
import { wrapQuery } from '@/app/query-compat';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';

export function useKnowledgeAuditEvents() {
  const organizationId = useAppSelector(selectOrganizationId);
  return wrapQuery(api.useListKnowledgeAuditEventsQuery(organizationId ?? '', {
    skip: !organizationId,
    refetchOnMountOrArgChange: 15,
  }));
}
