import { api } from '@/app/api';
import { wrapMutation, wrapQuery } from '@/app/query-compat';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';

export function usePersonaDocumentsQuery(personaId: string | undefined) {
  const organizationId = useAppSelector(selectOrganizationId);
  return wrapQuery(api.useListPersonaDocumentsQuery(
    { orgId: organizationId ?? 'anonymous', personaId: personaId ?? '' },
    { skip: !personaId },
  ));
}

export function useUploadPersonaDocumentMutation(personaId: string) {
  const [trigger, result] = api.useUploadPersonaDocumentMutation();
  return wrapMutation(
    ({ file, onProgress }: { file: File; onProgress?: (pct: number) => void }) =>
      trigger({ personaId, file, onProgress }),
    result,
  );
}

export function useDeletePersonaDocumentMutation(personaId: string) {
  const [trigger, result] = api.useDeletePersonaDocumentMutation();
  return wrapMutation(
    (docId: string) => trigger({ personaId, docId }),
    result,
  );
}
