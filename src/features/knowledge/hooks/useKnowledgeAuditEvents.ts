import { useQuery } from '@tanstack/react-query';
import { knowledgeClient } from '@/services/knowledge-client';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';

export function knowledgeAuditEventsQueryKey(orgId: string | null) {
  return ['knowledge-audit-events', orgId] as const;
}

export function useKnowledgeAuditEvents() {
  const organizationId = useAppSelector(selectOrganizationId);

  return useQuery({
    queryKey: knowledgeAuditEventsQueryKey(organizationId),
    queryFn: () => knowledgeClient.listAuditEvents({ limit: 100 }),
    enabled: Boolean(organizationId),
    staleTime: 15 * 1000,
  });
}
