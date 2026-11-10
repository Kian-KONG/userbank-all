import { api } from '@/app/api';
import { wrapQuery } from '@/app/query-compat';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';

export function useAllKnowledgeDocuments() {
  const organizationId = useAppSelector(selectOrganizationId);
  return wrapQuery(api.useListAllKnowledgeDocumentsQuery(organizationId ?? '', {
    skip: !organizationId,
  }));
}

export function useVisibleKnowledgeDocuments() {
  const organizationId = useAppSelector(selectOrganizationId);
  return wrapQuery(api.useListVisibleKnowledgeDocumentsQuery(organizationId ?? '', {
    skip: !organizationId,
    pollingInterval: 5000,
  }));
}
