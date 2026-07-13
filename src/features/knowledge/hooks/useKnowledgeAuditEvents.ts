import { useQuery } from '@tanstack/react-query';
import { knowledgeClient } from '@/services/knowledge-client';
import { useAuthStore } from '@/stores/auth';

export function knowledgeAuditEventsQueryKey(orgId: string | null) {
  return ['knowledge-audit-events', orgId] as const;
}

export function useKnowledgeAuditEvents() {
  const organizationId = useAuthStore((state) => state.organizationId);

  return useQuery({
    queryKey: knowledgeAuditEventsQueryKey(organizationId),
    queryFn: () => knowledgeClient.listAuditEvents({ limit: 100 }),
    enabled: Boolean(organizationId),
    staleTime: 15 * 1000,
  });
}
