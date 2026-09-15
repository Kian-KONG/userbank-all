import { useEffect } from 'react';
import { api } from '@/app/api';
import { wrapQuery } from '@/app/query-compat';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import type { KnowledgeSourceType } from '@/types/knowledge';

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

export function useKnowledgeDocuments(sourceType: KnowledgeSourceType) {
  const organizationId = useAppSelector(selectOrganizationId);
  return wrapQuery(api.useListKnowledgeDocumentsBySourceQuery(
    { orgId: organizationId ?? '', sourceType },
    { skip: !organizationId, pollingInterval: 5000 },
  ));
}

export function useKnowledgeDocumentQuery(id: string | undefined) {
  const result = wrapQuery(api.useGetKnowledgeDocumentQuery(id ?? '', { skip: !id }));
  const indexing = result.data?.status === 'pending' || result.data?.status === 'processing';

  useEffect(() => {
    if (!id || !indexing) return;
    const timer = window.setInterval(() => {
      void result.refetch();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [id, indexing, result.refetch]);

  return result;
}
