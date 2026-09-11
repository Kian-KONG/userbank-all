import { useQuery } from '@tanstack/react-query';
import { useAppSelector } from '@/app/hooks';
import { selectOrganizationId } from '@/features/auth/model/auth-selectors';
import { meClient } from '@/services/me-client';

export function useOrgFeatures() {
  const organizationId = useAppSelector(selectOrganizationId);

  return useQuery({
    queryKey: ['org-features', organizationId] as const,
    queryFn: () => meClient.getMe(),
    enabled: Boolean(organizationId),
    staleTime: 30 * 1000,
  });
}

export function useCanUploadFiles(): boolean {
  const { data } = useOrgFeatures();
  return data?.canUploadFiles ?? false;
}

export function useCanManageOrgKnowledge(): boolean {
  const { data } = useOrgFeatures();
  return data?.canManageOrgKnowledge ?? false;
}

/** Org profile `fileUpload` flag (informational; writes require knowledge writer role). */
export function useOrgFileUploadEnabled(): boolean {
  const { data } = useOrgFeatures();
  return data?.orgFileUploadEnabled ?? false;
}

export function useCanAccessKnowledgeLibrary(): boolean {
  const { data } = useOrgFeatures();
  return data?.canAccessKnowledgeLibrary ?? data?.features?.knowledgeLibrary ?? true;
}

export function useCanEditSystemPrompt(): boolean {
  const { data } = useOrgFeatures();
  return data?.canEditSystemPrompt ?? false;
}

export function useCanSwitchChatModel(): boolean {
  const { data } = useOrgFeatures();
  return data?.canAccessChatModelLab ?? data?.canSwitchChatModel ?? false;
}

export function useCanAccessChatModelLab(): boolean {
  return useCanSwitchChatModel();
}

export function useCanResetOrgPasswords(): boolean {
  const { data } = useOrgFeatures();
  return data?.canResetOrgPasswords ?? false;
}

export function useAvailableChatModels(): readonly string[] {
  const { data } = useOrgFeatures();
  return data?.chatModels ?? [];
}
